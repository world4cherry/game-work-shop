"""Read back an author distribution against the engineering checkout, without executing its code."""
import hashlib
import json
import re
import runpy
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

if not __debug__:
    raise SystemExit('Verification requires assertions. Do not pass -O.')

PROJECT = Path(__file__).resolve().parents[2]
SHOP = PROJECT / 'workshop'
EXPERIMENTS = SHOP / 'experiments'
check = runpy.run_path(str(EXPERIMENTS / 'verify-author-zip.py'))['check']
scan = runpy.run_path(str(EXPERIMENTS / 'at18-unpack.py'))['scan']
TOOLS = 'files level pack play site environment transfer batch'.split()
MODULES = {
    'playwright': '037e856836e7b45c47e642169b8069700f1ca759c1d28af100efa78bab9110e0',
    'playwright-core': 'da10ee8e584276bc2fe3519806da175aeceac89c284a71e7873043ded931c616',
}
GUIDES = ('ASSETS CAPABILITIES EXPORT INTERACTION LAYOUT LEVEL-DESIGN LEVEL-FORMAT '
          'LIMITATIONS QUICKSTART TESTING TRANSFER TROUBLESHOOTING VISUAL-QUALITY').split()
NOTICES = ('ajv esbuild fast-deep-equal fast-uri json-schema-traverse noble-hashes '
           'rapier3d-compat require-from-string three vite').split()
SCHEMAS = [s + '.schema.json' for s in 'Acceptance Capability Level Report Solution'.split()]
STATIC = {'.gitattributes', '.gitignore', 'README.md', 'AGENTS.md', 'tests/author.test.mjs',
          'licenses/ASSETS.md', 'licenses/LIBRARIES.md',
          *('licenses/' + f + '.txt' for f in NOTICES), *('docs/' + f + '.md' for f in GUIDES),
          *('tools/' + f + '.mjs' for f in TOOLS)}
SCOPE = STATIC | {'CONTENTS.sha256', 'runtime-manifest.json', 'package.json', 'package-lock.json',
                  'runtime/package.json', 'runtime/kit.json', 'runtime/tools/hash.mjs',
                  'runtime/dist.tsv', 'runtime/dist-test.tsv',
                  *('runtime/' + f + '.mjs' for f in 'contracts/author contracts/cli tools/serve tools/compose tools/kit tools/replay'.split()),
                  *('runtime/contracts/' + f for f in [*SCHEMAS, 'registry.json']),
                  *('runtime/catalog/' + f for f in 'assets.json approved.json grab3d.json choose.mjs pins.json'.split())}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def allowed(name):
    safe = all(p and p not in ('.', '..') and p[-1] not in '. ' for p in name.split('/'))
    assert safe and not re.search(r'[:\\\x00-\x1f]', name), 'unsafe path'
    assert name in SCOPE or re.fullmatch(
        r'runtime/catalog/objects/[0-9a-f]{64}\.glb|'
        r'runtime/dist(?:-test)?/(?:index\.html|assets/[\w-]+\.(?:css|js))|'
        r'node_modules/(?:playwright|playwright-core)/.+', name), 'scope: ' + name


def compare(a, b):
    assert not a.samefile(b), 'identical file object'
    with a.open('rb') as left, b.open('rb') as right:
        while True:
            data = left.read(2**20)
            assert data == right.read(2**20), 'different ZIP bytes'
            if not data:
                break


def source_identity(commit):
    # Reconstruct the release-input TSV independently from the selected tree.
    # A later documentation-only checkout can still check the same inputs.
    assert re.fullmatch(r'[0-9a-f]{40}', commit)
    paths = ['workshop/' + name for name in ('author', 'author-player', 'player', 'capabilities',
             'contracts', 'engine', 'tools', 'workbench', 'package.json', 'package-lock.json', 'tsconfig.json')]
    paths.append('art-review/catalog/choose.mjs')
    raw = subprocess.check_output(['git', '--no-replace-objects', 'ls-tree', '-rz', commit, '--', *paths],
                                  cwd=PROJECT)
    rows = {}
    for record in raw.rstrip(b'\0').split(b'\0'):
        header, key = record.split(b'\t', 1)
        mode, kind, blob = header.split()
        assert mode in (b'100644', b'100755') and kind == b'blob' and key not in rows
        path = PROJECT / key.decode('utf-8')
        assert path.resolve(strict=True) == path and path.is_file()
        data = path.read_bytes()
        length = str(len(data)).encode('ascii')
        assert hashlib.sha1(b'blob ' + length + b'\0' + data).hexdigest().encode() == blob, key
        rows[key] = sha(data).encode() + b'\t' + length + b'\t' + key + b'\n'
    return sha(b''.join(rows[k] for k in sorted(rows)))


def verify(folder, commit, staged):
    meta = check(folder, staged=staged)
    assert re.fullmatch(r'[0-9a-f]{40}', commit)
    origin = meta['origin']
    assert (origin['branch'], origin['dirty'], origin['commit']) == ('main', False, commit)
    assert origin['inputs'] == source_identity(commit), 'Release inputs differ from trusted source'
    assert origin['lock'] == sha((SHOP / 'package-lock.json').read_bytes())
    assert meta['state'] == 'built-pending-review'
    assert meta['audit'] == {'assets': 499, 'models': 499, 'bytes': 347574788}
    assert meta['players']['release'] != meta['players']['observe']
    version = meta['version']
    assert re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?', version)
    name = 'AI-Level-Authoring-v' + version + '.zip'
    with ZipFile(folder / name) as z:
        files = set(z.namelist())
        assert SCOPE <= files, sorted(SCOPE - files)
        pins = json.loads(z.read('runtime/catalog/pins.json'))
        assert pins == json.loads((SHOP / 'tools/intake-pins.json').read_bytes())
        assert sha(z.read('runtime/catalog/pins.json')) == meta['pins']
        for key, pin in pins.items():
            assert sha(z.read('runtime/catalog/' + key)) == pin
        models = json.loads(z.read('runtime/catalog/assets.json'))['assets']
        assert len(models) == len({r['id'] for r in models}) == len({r['sha256'] for r in models}) == 499
        assert sum(m['bytes'] for m in models) == 347574788
        assert all(m['license'] == 'CC0-1.0' and m['source'] and m['proof'] for m in models)
        paths = {'runtime/catalog/objects/' + m['sha256'] + '.glb': m for m in models}
        assert set(paths) == {f for f in files if f.endswith('.glb')}
        for key in SCHEMAS + ['registry.json']:
            assert z.read('runtime/contracts/' + key) == (SHOP / 'contracts' / key).read_bytes()
        for key in STATIC:
            src = SHOP / 'author' / key
            if key in ('AGENTS.md', 'tests/author.test.mjs'):
                src = Path(str(src) + '.template')
            if key in ('tools/environment.mjs', 'tools/transfer.mjs', 'tools/batch.mjs'):
                src = SHOP / key
            assert src.read_bytes() == z.read(key), key
        for key in ['package.json', 'package-lock.json']:
            reference = json.loads((SHOP / 'author' / key).read_bytes())
            reference['version'] = version
            if 'packages' in reference:
                reference['packages']['']['version'] = version
            assert json.loads(z.read(key)) == reference
        kit = json.loads(z.read('runtime/kit.json'))
        assert kit == dict(schemaVersion=1, players=meta['players'], scope='local', budget={})
        checks = {k: [] for k in MODULES}
        for key in sorted(files, key=lambda f: f.encode()):
            allowed(key)
            data = z.read(key)
            scan(key, data, True)
            if key in paths:
                asset = paths[key]
                assert sha(data) == asset['sha256'] and len(data) == asset['bytes']
                assert data[:4] == b'glTF' and int.from_bytes(data[4:8], 'little') == 2
                assert int.from_bytes(data[8:12], 'little') == len(data)
            if key.startswith('node_modules/'):
                _, module, subpath = key.split('/', 2)
                checks[module].append(f'{sha(data)}\t{len(data)}\t{subpath}\n')
        for module, lines in checks.items():
            assert sha(''.join(lines).encode()) == MODULES[module], 'unapproved dependency tree ' + module
        for directory in ('dist', 'dist-test'):
            items = {k for k in files if k.startswith('runtime/' + directory + '/')}
            assert len(items) == 3 and {Path(f).suffix for f in items} == {'.html', '.js', '.css'}
    return meta, folder / name


def controls():
    cases = [
        (allowed, 'qa/answer.mjs'), (allowed, 'runtime/qa/answer.json'),
        (allowed, 'projects/demo/level.json'), (allowed, 'licenses/../README.md'),
        (allowed, 'node_modules/playwright/../../private.js'), (allowed, 'tests/solution.json'),
        (scan, 'qa/ct.mjs', b'', True), (scan, 'tools/level.mjs', b'window.ct.run()', True),
        (scan, 'docs/QUICKSTART.md', b'{"steps":[{"type":"down"}]}', True),
        (scan, 'runtime/dist/assets/a.js', b'CT_INTERNAL', False),
        (scan, 'runtime/tools/kit.mjs', b'fly-left', True)]
    for fun, *args in cases:
        try:
            fun(*args)
        except AssertionError:
            continue
        raise AssertionError('accepted injected content ' + args[0])
    allowed('tools/level.mjs')
    scan('tools/level.mjs', b'export {}', True)
    print('release boundary controls', len(cases), 'rejected; clean control passed')


if __name__ == '__main__':
    controls()
    if sys.argv[1:] == ['--controls']:
        sys.exit(0)
    if len(sys.argv) not in (3, 4):
        raise SystemExit('verify.py <trusted commit> <distribution dir> [second staged build dir]')
    double = len(sys.argv) == 4
    a, first = verify(Path(sys.argv[2]), sys.argv[1], double)
    if double:
        b, second = verify(Path(sys.argv[3]), sys.argv[1], True)
        assert a == b, 'different metadata'
        compare(first, second)
    print(json.dumps({'sha256': a['sha256'], 'files': a['files'], 'byteComparison': double}))
