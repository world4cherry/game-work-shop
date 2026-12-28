"""Read two mainline builds independently, scan private markers and unpack ZIP A.

Run in workshop with python -B experiments/at18-unpack.py <build-A> <build-B> <new-directory>
The verifier consumes trusted, locally generated outputs only.
"""
import hashlib
from functools import lru_cache
import json
import re
import runpy
import sys
import zipfile
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


PROJECT = Path(__file__).resolve().parents[2]


@lru_cache(maxsize=1)
def registered(root=PROJECT):
    """Only trust the checkout's content pin, never an ID list from the ZIP."""
    try:
        raw = (root/'qa/fixtures/manifest.json').read_bytes()
        scope = json.loads((root/'workshop/tools/review-scope.json').read_bytes())
        manifest = json.loads(raw)
        assert scope['dataRef'] == 'content-v1-' + sha(raw)
        rows = manifest['revisions']
        assert manifest['schemaVersion'] == 1 and rows and len(rows) == len({r['key'] for r in rows})
        assert all(r['location'] in ('fixture', 'production') and
                   re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*', r['key']) for r in rows)
    except (OSError, KeyError, TypeError, ValueError, AssertionError) as exc:
        raise AssertionError('E_REGISTRY missing or invalid trusted content manifest') from exc
    names = sorted({re.escape(r['key'].split('@')[0].encode()) for r in rows})
    ident = rb'(?:' + b'|'.join(names) + rb'|[a-z]\d{2,})'
    return re.compile(rb'(?<![\w.-])' + ident + rb'@\d+|'
                      rb'(?:[?&](?:levelId|id)=|\blevels/|\b(?:levelId|id)["\x27]?\s*:\s*["\x27])'
                      + ident + rb'(?![\w.-])', re.I)


RESTRICTED = re.compile(
    r'(^|/)(?:qa|fixtures|controlled|ct-browser|private|\.git|\.cache|\.author-check|projects|production|'
    r'levels|reports|experiments|evidence|selfcheck|output|workbench|\.env(?:\.[^/]*)?|[^/]*\.(?:frames\.json|map)|'
    r'(?:task|level|solution|acceptance|layout|plan|art|approval)\.json|preview\.webp)(?:/|$)', re.I)
CONTROL = re.compile(
    rb'\b(?:CT_INTERNAL|CT_CLOSED|CT_TIME|CT_TIMER|CT_COMMAND|CT_UNCONFIRMED|controlledSession|ControlledTime)\b'
    rb'|(?:window|globalThis|self)\s*(?:\??\.\s*ct\b|(?:\?\.)?\s*\[\s*["\x27]ct["\x27]\s*\])'
    rb'|qa/ct-(?:plan|drive)', re.I)
AUTH = re.compile(
    rb'WORKSHOP_(?:APPROVED_\w+|KIT_HASH)|__AUTHOR_KIT__|H10_COMPOSE|\btaskHash\b|BEGIN [A-Z ]*PRIVATE KEY'
    rb'|(?:authorization["\x27]?\s*[:=]\s*["\x27]?bearer\s+|'
    rb'(?:api[_-]?key|access[_-]?token|auth[_-]?token)["\x27]?\s*[:=]\s*["\x27])[a-z0-9._~-]{8,}', re.I)
PRIVATE = re.compile(
    rb'\b(?:steps|cases)["\x27]?\s*:\s*\[\s*\{|'
    rb'\bwinCondition["\x27]?\s*:\s*\{[^{}]{0,2048}?\btype["\x27]?\s*:\s*["\x27]|'
    rb'\b(?:answer|caseId|actionId|solutionId)["\x27]?\s*[:=]\s*["\x27][\w.-]+["\x27]|'
    rb'\bexpected["\x27]?\s*:\s*\{\s*["\x27]?(?:raw["\x27]?\s*:\s*\{\s*[^\s}]|settlements["\x27]?\s*:\s*\d)|'
    rb'sourceMappingURL\s*=\s*data:|(?:^|/)qa/fixtures/|\.\./(?:production|art-review)/|'
    rb'\.gamelevel-review|\.git/objects|\.cache/author-build|/(?:home|Users|tmp)/[^/\s]+/|'
    rb'(?<![\w/-])[a-z]+-\d{2}@\d', re.I)
ESCAPE = re.compile(rb'(?:\\+(?:u00|x)|%)([a-f\d]{2})', re.I)


def scan(name, data, private):
    assert not RESTRICTED.search(name.replace('\\', '/')), 'private path ' + name
    if private:
        refs = registered()
    if name.endswith('.glb'):
        if private:
            assert name == 'runtime/catalog/objects/' + sha(data) + '.glb', 'model path ' + name
        return
    text = ESCAPE.sub(lambda hit: bytes([int(hit[1], 16)]), data)
    text = re.sub(rb'\\+(["\x27])', rb'\1', text)
    cleaned = re.sub(rb'\\+[nrt]', b' ', text)
    paths = re.sub(rb'[\\/]+', b'/', text)
    assert not CONTROL.search(paths) and not CONTROL.search(cleaned), 'controlled entry point in ' + name
    if private:
        assert not AUTH.search(cleaned), 'authorization marker in ' + name
    if private and not name.startswith('node_modules/'):
        # Unlabelled case names are private even without the surrounding array.
        # Ordinary asset keys carry a namespace / version, not a bare case slug.
        label = re.fullmatch(rb'\s*["\x27]?[a-z][\w]*(?:-[a-z][\w]*)+["\x27]?\s*', text, re.I)
        assert not (label or refs.search(paths) or refs.search(cleaned) or
                    PRIVATE.search(cleaned) or PRIVATE.search(paths)), 'private sample in ' + name


def main(a, b, out):
    assert a != b and not a.samefile(b)
    check = runpy.run_path(str(Path(__file__).with_name('verify-author-zip.py')))['check']
    meta = check(a)
    assert meta == check(b), 'different build inputs, tools, players or ZIP bytes'
    name = 'AI-Level-Authoring-v' + meta['version'] + '.zip'
    assert not (a/name).samefile(b/name)
    assert meta['origin']['branch'] == 'main'
    builds = {}
    for root in ('dist', 'dist-test', 'dist-desk'):
        assert (Path(root)/'index.html').is_file(), root
        files = {}
        for path in Path(root).rglob('*'):
            if path.is_file():
                data = path.read_bytes()
                scan(path.as_posix(), data, False)
                files[path.relative_to(root).as_posix()] = sha(data)
        builds[root] = files
    out.mkdir()
    kit = out / 'kit'
    kit.mkdir()
    with zipfile.ZipFile(a/name) as archive:
        for key in archive.namelist():
            assert all(part not in ('', '.', '..') and not part.endswith(('.', ' ')) for part in key.split('/'))
            data = archive.read(key)
            scan(key, data, True)
            target = kit/key
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as dest:
                dest.write(data)
            assert sha(target.read_bytes()) == sha(data), key
        assert len([f for f in kit.rglob('*') if f.is_file()]) == meta['files']
    report = {'schemaVersion': 1, 'builds': [str(a), str(b)], 'sources': meta['origin'],
              'players': meta['players'], 'files': meta['files'], 'zip': meta['sha256'],
              'contents': meta['contents'], 'main': builds}
    (out/'unpack.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('verified, scanned and extracted', meta['sha256'], kit)


if __name__ == '__main__':
    if not __debug__ or len(sys.argv) != 4:
        sys.exit('python -B experiments/at18-unpack.py <build-A> <build-B> <new-directory> (no -O)')
    main(*(Path(p).resolve() for p in sys.argv[1:]))
