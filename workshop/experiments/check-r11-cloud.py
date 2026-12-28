"""Offline operator check only. Keep this file and its output out of author sessions."""
from collections import Counter
from hashlib import file_digest, sha256
import json
from pathlib import Path, PurePosixPath
import re
import struct
import sys
import zipfile

MAIN = Path(__file__).resolve().parents[2]
PRIVATE = re.compile(r'(^|/)(?:\.git|\.cache|\.author-check|projects|production|levels|reports|'
                     r'experiments|evidence|selfcheck|output|private|parent|sources|workbench|qa|'
                     r'fixtures|controlled|ct-browser|\.env(?:\.[^/]*)?|[^/]*\.frames\.json|'
                     r'(?:task|level|solution|acceptance|layout|plan|art|approval)\.json|preview\.webp)(/|$)', re.I)
SIGNAL = re.compile(
    rb'\b(?:L\d{2,}|E03|H10|P01|C03|WORKSHOP_KIT_HASH|WORKSHOP_APPROVED_\w+|__AUTHOR_KIT__|'
    rb'H10_COMPOSE|taskHash|CT_(?:INTERNAL|CLOSED|TIME|TIMER|COMMAND|UNCONFIRMED)|controlledSession|ControlledTime)\b|'
    rb'(?:window|globalThis|self)\s*(?:\??\.\s*ct\b|(?:\?\.)?\s*\[\s*["\x27]ct["\x27]\s*\])|'
    rb'(?:^|/)(?:workbench|production|qa/fixtures)/|qa/ct-(?:plan|drive)|BEGIN [A-Z ]*PRIVATE KEY|'
    rb'(?:authorization["\x27]?\s*[:=]\s*["\x27]?bearer\s+|'
    rb'(?:api[_-]?key|access[_-]?token|auth[_-]?token)["\x27]?\s*[:=]\s*["\x27])[a-z0-9._~-]{8,}|'
    rb'\b(?:steps|cases)["\x27]?\s*:\s*\[\s*\{|\bwinCondition["\x27]?\s*:\s*\{[^{}]{0,2048}?\btype["\x27]?\s*:\s*["\x27]|'
    rb'\b(?:answer|actionId|caseId|solutionId)["\x27]?\s*[:=]\s*["\x27][\w.-]+["\x27]|'
    rb'\bexpected["\x27]?\s*:\s*\{\s*["\x27]?(?:raw["\x27]?\s*:\s*\{\s*[^\s}]|settlements["\x27]?\s*:\s*\d)|'
    rb'sourceMappingURL\s*=\s*data:', re.I)
NESTED = {'.tar', '.zip', '.gz', '.tgz', '.rar', '.7z', '.map', '.br'}
IMAGES = {'.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.avif'}


def check(value, detail):
    if not value:
        raise ValueError(detail)


def reference_material(root=MAIN):
    """Rebuild the content fingerprint from the offline operator's checkout."""
    manifest, scope = root/'qa/fixtures/manifest.json', root/'workshop/tools/review-scope.json'
    check(manifest.is_file() and scope.is_file(), 'E_REGISTRY missing trusted inputs')
    raw = manifest.read_bytes()
    check(json.loads(scope.read_bytes())['dataRef'] == 'content-v1-' + sha256(raw).hexdigest(),
          'E_REGISTRY untrusted content index')
    index = json.loads(raw)
    check(index['schemaVersion'] == 1 and index['revisions'], 'E_REGISTRY empty content index')
    prior, keys, ids = {}, set(), set()
    bases = {'fixture': root/'qa/fixtures/levels', 'production': root/'production/levels'}
    for row in index['revisions']:
        key = row['key']
        check(re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*', key)
              and key not in keys and row['location'] in bases, 'E_REGISTRY invalid revision')
        keys.add(key)
        ident, version = key.split('@')
        ids.add(re.escape(ident.encode()))
        folder = bases[row['location']]/ident/version
        check(folder.is_dir() and folder.resolve() == folder, 'E_REGISTRY missing revision ' + key)
        lines = []
        for path in sorted(folder.iterdir(), key=lambda p: p.name):
            check(path.is_file() and path.resolve() == path, 'E_REGISTRY invalid input ' + key)
            data = path.read_bytes()
            digest = sha256(data)
            lines.append(f'{digest.hexdigest()}\t{len(data)}\t{path.name}\n')
            prior[path] = digest.digest()
        check(len(lines) == row['files'] and sha256(''.join(lines).encode()).hexdigest() == row['digest'],
              'E_REGISTRY changed reference material ' + key)
    actual = {(p.parent.name + '@' + p.name, place) for place, base in bases.items()
              for p in base.glob('*/*') if p.is_dir()}
    check(actual == {(r['key'], r['location']) for r in index['revisions']} and prior,
          'E_REGISTRY unregistered or missing material')
    ident = rb'(?:' + b'|'.join(sorted(ids)) + rb'|[a-z]\d{2,})'
    references = re.compile(rb'(?<![\w.-])' + ident + rb'@\d+|'
                            rb'(?:[?&](?:id|levelId)=|\blevels/|\b(?:levelId|id)["\x27]?\s*:\s*["\x27])'
                            + ident + rb'(?![\w.-])', re.I)
    return prior, references


def screen(name, data, references):
    raw = re.sub(rb'(?:\\+(?:u00|x)|%)([0-9a-f]{2})', lambda m: bytes([int(m[1], 16)]), data, flags=re.I)
    raw = re.sub(rb'\\+(["\x27])', rb'\1', raw)
    text = re.sub(rb'\\+[nrt]', b' ', raw)
    paths = re.sub(rb'[\\/]+', b'/', raw)
    check(not (references.search(paths) or references.search(text) or
               SIGNAL.search(paths) or SIGNAL.search(text)), 'Private signal ' + name)


def permitted_path(name):
    check(not re.search(r'[:\\\x00-\x1f]', name) and
          all(p and p not in ('.', '..') and not p.endswith(('.', ' ')) for p in name.split('/')), name)
    check(not PRIVATE.search(name) and PurePosixPath(name).suffix.lower() not in NESTED, name)


def review(archive):
    prior, references = reference_material()
    old = set(prior.values())
    counts = Counter()
    extras = 0
    with zipfile.ZipFile(archive) as z:
        check(not z.comment, 'Archive comment')
        check(len(set(k.casefold() for k in z.namelist())) == len(z.namelist()), 'Duplicate entry')
        kit = json.loads(z.read('runtime/kit.json'))
        check(kit['scope'] == 'local' and kit['schemaVersion'] == 1 and kit['budget'] == {}, 'Kit type')
        for info in z.infolist():
            name = info.filename
            suffix = PurePosixPath(name).suffix.lower()
            check(not info.comment and not info.extra, name)
            permitted_path(name)
            data = z.read(info)
            check(sha256(data).digest() not in old, name)
            if name.startswith('node_modules/'):
                counts['vendor'] += 1
                counts['vendorImages'] += suffix in IMAGES
                counts['vendorSkillDocs'] += name.endswith('/SKILL.md')
                continue
            check(suffix not in IMAGES, name)
            if suffix == '.glb':
                magic, version, length, size, kind = struct.unpack_from('<4s4I', data)
                check((magic, version, length, kind) == (b'glTF', 2, len(data), 0x4E4F534A), name)
                data = data[20:20+size]
                gltf = json.loads(data)
                check(not any('uri' in item for key in ['buffers', 'images'] for item in gltf.get(key, [])), name)
                counts['glb'] += 1
                counts['glbWithImages'] += bool(gltf.get('images'))
                extras += len(re.findall(rb'"extras"\s*:\s*\{', data))
            else:
                counts['otherNonVendor'] += 1
            screen(name, data, references)
    with archive.open('rb') as file:
        digest = file_digest(file, 'sha256').hexdigest()
    return dict(scope='ordinary-archive-screen-only', sha256=digest,
                entries=len(z.namelist()), historyFiles=dict(Counter(path.name for path in prior)),
                counts=dict(counts), glbExtrasBlocks=extras, knownByteMatches=0,
                privatePaths=0, signalHitsOutsideVendor=0, formalV03='pending', readyFor52=False)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('python check-r11-cloud.py <ordinary author ZIP>')
    print(json.dumps(review(Path(sys.argv[1])), indent=2))
