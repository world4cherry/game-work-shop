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
unpack = runpy.run_path(str(EXPERIMENTS / 'at18-unpack.py'))
scan = unpack['scan']
TOOLS = 'files level pack play site environment transfer batch'.split()
MODULES = {
    'playwright': '037e856836e7b45c47e642169b8069700f1ca759c1d28af100efa78bab9110e0',
    'playwright-core': 'da10ee8e584276bc2fe3519806da175aeceac89c284a71e7873043ded931c616',
}
GUIDES = ('ASSETS CAPABILITIES EXPORT INTERACTION LAYOUT LEVEL-DESIGN LEVEL-FORMAT '
          'LIMITATIONS PARTS QUICKSTART TESTING TRANSFER TROUBLESHOOTING VISUAL-QUALITY').split()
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
                  *('runtime/' + f + '.mjs' for f in 'contracts/author contracts/cli tools/serve tools/compose tools/kit tools/replay tools/project-assets tools/project-reducer'.split()),
                  *('runtime/contracts/' + f for f in [*SCHEMAS, 'registry.json']),
                  *('runtime/catalog/' + f for f in 'assets.json legacy.json approved.json grab3d.json simready.json simready-extra.json manifest.json CC-BY-4.0.txt choose.mjs pins.json'.split())}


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
    paths.extend(['art-review/catalog/choose.mjs', 'art-review/author'])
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


def check_catalog(z, models):
    # Independent review points. Pin the complete original Grab3D subset and
    # reconstruct the expected source URI rather than trusting packaged labels.
    grab = [m for m in models if m['proof'] == 'grab3d.json']
    assert len(grab) == 29 and sum(m['bytes'] for m in grab) == 14160860
    assert sha(('\n'.join(sorted(m['id'] for m in grab)) + '\n').encode()) == (
        '3821660e5628ed73b0d2c63bd32cc44cda4a99ad540bc87ffeeb8664639e5357')
    archived = json.loads(z.read('runtime/catalog/legacy.json'))['assets']
    assert len(archived) == 470 and all(m['proof'] == 'grab3d.json' for m in archived)
    assert not {r['sha256'] for r in archived}.intersection(r['sha256'] for r in models)
    grab += archived
    assert len(grab) == 499 and sum(m['bytes'] for m in grab) == 347574788
    assert all(m['author'] == 'Grab3D' and m['license'] == 'CC0-1.0' and
               m['source'].startswith('https://grab3d.com/models/') for m in grab)
    assert sha(z.read('runtime/catalog/approved.json')) == '83da46b9406061504a4710a30c1736fab1b505e62f1a81b04e896066e6139e2b'
    assert sha(z.read('runtime/catalog/grab3d.json')) == '52ef0ea12757e1c7b157371e1ac89648a49f1f170cd53fc1eaf09de99edfe226'
    approvals = json.loads(z.read('runtime/catalog/approved.json'))['approved']
    assert {r['id']: r['sha256'] for r in approvals} == {r['id']: r['sha256'] for r in grab}
    sim = [m for m in models if m['proof'] == 'simready.json']
    assert len(sim) == 16 and sum(m['bytes'] for m in sim) == 23580228
    radio, = (m for m in sim if m['id'] == 'nvidia-simready/appliance-radio-old-a01@1')
    rev = 'c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
    src = 'https://huggingface.co/datasets/nvidia/simready-assets/'
    slug = 'appliance_radio_old_a01'
    usd = 'simready_usd/sm_appliance_radio_old_a01_01.usda'
    assert (radio['id'],radio['version'],radio['author'],radio['license'],radio['bytes']) == (
        'nvidia-simready/appliance-radio-old-a01@1',1,'NVIDIA','CC-BY-4.0',11164148)
    assert radio['source'] == src+'tree/'+rev+'/'+slug
    assert radio['original'] == src+'resolve/'+rev+'/'+slug+'/'+usd
    assert radio['sha256'] == '32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89'
    assert radio['inputHash'] == '583a4176d72f44c98f12b74800147540f5e3eacf263848622ec95bcf41954011'
    evidence = json.loads(z.read('runtime/catalog/simready.json'))
    assert evidence['terms'] == 'https://creativecommons.org/licenses/by/4.0/' and evidence['license'] == radio['license']
    records = {r['id']: r for r in evidence['records']}
    assert evidence['schemaVersion'] == 1 and len(records) == len(evidence['records']) == len(sim)
    record = records[radio['id']]
    assert record['converter']['version'] == 1 and 'slug' not in record
    assert record['packageHash'] == '473b2784c12900294f677ad9bb7301e38cfb5c18571e648a2e35548829439b9c'
    assert all(record[k] == v for k, v in radio.items())
    assert record['revision'] == rev and record['changes'] and 'NVIDIA' in record['notice']
    archive = {f['path']: f for f in record['files']}
    assert len(archive) == 54 and sum(f['bytes'] for f in archive.values()) == 171497505
    assert archive[usd]['sha256'] == radio['inputHash']
    assert archive['.metadata/LICENSE.txt']['sha256'] == sha(z.read('runtime/catalog/CC-BY-4.0.txt')) == (
        '9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411')
    # Independent source inventory for the 15 v2 conversions. Each sorted row
    # binds the original case, package identity and [path, sha256, byte count]
    # of every selected upstream file, checked against the native packages.
    extra = json.loads(z.read('runtime/catalog/simready-extra.json'))
    assert (extra['license'], extra['terms'], extra['schemaVersion']) == (radio['license'], evidence['terms'], 1)
    newer = [m for m in models if m['proof'] == 'simready-extra.json']
    assert len(newer) == len(extra['records']) == 8 and sum(m['bytes'] for m in newer) == 8484732
    records.update({r['id']: r for r in extra['records']})
    assert len(records) == 24
    inventory, extra_inventory = [], []
    for model in sim + newer:
        r = records[model['id']]
        assert all(r[key] == value for key, value in model.items())
        assert (r['version'], r['pack'], r['author'], r['license']) == (1, 'nvidia-simready', 'NVIDIA', 'CC-BY-4.0')
        assert r['revision'] == rev and 'NVIDIA' in r['notice'] and r['changes'].strip()
        files = {item['path']: item for item in r['files']}
        assert len(files) == len(r['files'])
        assert files['.metadata/LICENSE.txt']['sha256'] == archive['.metadata/LICENSE.txt']['sha256']
        assert {'com.nvidia.simready.packaging.json', '.metadata/com.nvidia.simready.packaging.bom.json',
                'simready_usd/payloads/Physics/physics.usda'} <= files.keys()
        nodes = r['converter']['nodes']
        bodies = {n['usdBody'] for n in nodes}
        assert len(bodies) == len(nodes) > 0
        for i, node in enumerate(nodes):
            assert node['node'] == f'/nodes/{i}' and node['usdBody'].startswith('/RootNode/Geometry/')
            assert ('parent' in node) == ('joint' in node)
            if 'parent' in node:
                assert node['parent'] in bodies - {node['usdBody']} and node['joint'].startswith('/RootNode/Joints/')
        if model is radio:
            continue
        name = r['slug']
        assert re.fullmatch(r'[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*', name) and r['converter']['version'] == 2
        assert name in r['notice']
        assert r['id'] == 'nvidia-simready/' + name.lower().replace('_', '-') + '@1'
        assert r['source'] == src + 'tree/' + rev + '/' + name
        root, = (path for path in files if path in (f'simready_usd/sm_{name}_01.usd', f'simready_usd/sm_{name}_01.usda'))
        assert r['original'] == src + 'resolve/' + rev + '/' + name + '/' + root
        assert files[root]['sha256'] == r['inputHash']
        witness = sorted([item['path'], item['sha256'], item['bytes']] for item in r['files'])
        group = inventory if model['proof'] == 'simready.json' else extra_inventory
        group.append([name, r['packageId'], r['packageHash'], witness])
    assert len(inventory) == 15 and sum(len(row[3]) for row in inventory) == 444
    assert sha(json.dumps(sorted(inventory), separators=(',', ':')).encode()) == (
        'e74b57436e5c6b2becedf9e1b520714d74403798da2ba918476fbed20d5d0422')
    assert len(extra_inventory) == 8 and sum(len(row[3]) for row in extra_inventory) == 236
    assert sha(json.dumps(sorted(extra_inventory), separators=(',', ':')).encode()) == (
        'c47ec462899e37a157b67b33cb3ba85c1706437968dfd416ca3df8db553a5f69')
    raw = json.loads(z.read('runtime/catalog/manifest.json'))
    glbs = [m for m in models if m['proof'] == 'manifest.json']
    assert len(glbs) == len(raw['records']) == 12 and sum(m['bytes'] for m in glbs) == 39545724
    assert raw['schemaVersion'] == 1 and [r['model'] for r in raw['records']] == glbs
    assert [r['code'] for r in raw['records']] == [
        'NW-' + n for n in '0045 0054 0322 0330 0365 0384 0477 0901 0908 1033 1098 1163'.split()]
    inventory = json.loads((PROJECT / 'reference-library/art-resources/glb-files.json').read_bytes())
    source = 'https://huggingface.co/datasets/' + inventory['origins']['NW']
    for record in raw['records']:
        code, m, intake = record['code'], record['model'], record['intake']
        path, size, digest = inventory['files'][code]
        assert m['id'] == 'neoworld-10k/' + code.lower() + '@1' and m['style'] == 'realistic'
        assert m['license'] == intake['license'] == 'CC-BY-4.0' and m['notice'] and m['changes']
        assert m['author'] == intake['author'] and 'Doxi-AI' in m['author']
        assert m['original'] == source + '/' + path + '?download=true'
        assert m['source'] == source.replace('/resolve/', '/tree/') + '/' + path.rsplit('/', 1)[0]
        assert m['bytes'] == size == intake['bytes'] and m['inputHash'] == m['sha256'] == digest == intake['sha256']
    return records


def verify(folder, commit, staged):
    meta = check(folder, staged=staged)
    assert re.fullmatch(r'[0-9a-f]{40}', commit)
    origin = meta['origin']
    assert (origin['branch'], origin['dirty'], origin['commit']) == ('main', False, commit)
    assert origin['inputs'] == source_identity(commit), 'Release inputs differ from trusted source'
    assert origin['lock'] == sha((SHOP / 'package-lock.json').read_bytes())
    assert meta['state'] == 'built-pending-review'
    assert meta['audit'] == {'assets': 65, 'models': 65, 'bytes': 85771544}
    assert meta['players']['release'] != meta['players']['observe']
    version = meta['version']
    assert re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?', version)
    name = 'AI-Level-Authoring-v' + version + '.zip'
    with ZipFile(folder / name) as z:
        files = set(z.namelist())
        assert SCOPE <= files, sorted(SCOPE - files)
        pins = json.loads(z.read('runtime/catalog/pins.json'))
        assert pins == json.loads((SHOP / 'tools/author-pins.json').read_bytes())
        assert sha(z.read('runtime/catalog/pins.json')) == meta['pins']
        for key, pin in pins.items():
            assert sha(z.read('runtime/catalog/' + key)) == pin
        models = json.loads(z.read('runtime/catalog/assets.json'))['assets']
        assert len(models) == len({r['id'] for r in models}) == len({r['sha256'] for r in models}) == 65
        assert sum(m['bytes'] for m in models) == 85771544
        assert all(0 < m['bytes'] <= 12000000 for m in models)
        sim = check_catalog(z, models)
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
                if asset['id'] in sim:
                    gltf = json.loads(data[20:20 + int.from_bytes(data[12:16], 'little')])
                    assert 'NVIDIA' in gltf['asset']['copyright']
                    converter = sim[asset['id']]['converter']
                    assert [n['name'] for n in gltf['nodes']] == [n['name'] for n in converter['nodes']]
                    if converter['version'] == 2:
                        assert [n['translation'] for n in gltf['nodes']] == [n['translation'] for n in converter['nodes']]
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
        # Parts are embedded in the contract modules. Engineering tables and
        # unreviewed schema files must stay out of the distribution.
        (allowed, 'runtime/contracts/parts/schema.json'), (allowed, 'runtime/contracts/parts/observations.json'),
        (scan, 'qa/ct.mjs', b'', True), (scan, 'tools/level.mjs', b'window.ct.run()', True),
        (scan, 'docs/QUICKSTART.md', b'{"steps":[{"type":"down"}]}', True),
        (scan, 'runtime/dist/assets/a.js', b'CT_INTERNAL', False),
        (scan, 'runtime/tools/kit.mjs', b'synthetic-answer', True)]
    for fun, *args in cases:
        try:
            fun(*args)
        except AssertionError:
            continue
        raise AssertionError('accepted injected content ' + args[0])
    allowed('tools/level.mjs')
    scan('tools/level.mjs', b'export {}', True)
    for name in ('docs/PARTS.md', 'runtime/catalog/simready.json', 'runtime/catalog/CC-BY-4.0.txt'):
        allowed(name)
        assert name in SCOPE
    cloud = runpy.run_path(str(EXPERIMENTS / 'check-r11-cloud.py'))
    prior, references = cloud['reference_material']()
    assert prior
    refused = len(cases)

    def reject(expected, function, *args):
        nonlocal refused
        try:
            function(*args)
        except (AssertionError, ValueError) as error:
            assert expected in str(error), (expected, str(error))
            refused += 1
            return
        raise AssertionError('accepted ' + expected)

    # Missing trusted material must never silently become an empty deny list.
    for reader in (unpack['registered'], cloud['reference_material']):
        reject('E_REGISTRY', reader, PROJECT / 'qa/release')
    for name in ('QA/test.txt', 'runtime/controlled/task.mjs', 'docs/hidden.Frames.JSON',
                 'runtime/fixture.map', 'tools/Private/alias', 'tools/solution.json', 'runtime\\QA\\a.json'):
        reject('private path', scan, name, b'export {}', True)
        reject(name, cloud['permitted_path'], name)
    reject('model path', scan, 'runtime/extra.glb', b'not a pinned model', True)
    probe = 'runtime/tools/kit.mjs'
    registered = json.loads((PROJECT/'qa/fixtures/manifest.json').read_bytes())['revisions']
    for row in registered:
        ident, revision = row['key'].split('@')
        for text in (row['key'], ident + '%40' + revision, '?id=' + ident + '&v=' + revision,
                     f'\\LEVELS\\{ident}\\{revision}\\level.json',
                     json.dumps({'revision': int(revision), 'levelId': ident})):
            reject('private sample', scan, probe, text.encode(), True)
            reject('Private signal', cloud['screen'], probe, text.encode(), references)
    signals = {
        'controlled entry point': [b'window [ "ct" ]', rb'globalThis["\u0063t"]',
                                   b'self?.ct.run()', rb'qa\ct-plan', b'controlledSession', b'CT_UNCONFIRMED'],
        'authorization marker': [b'WORKSHOP_APPROVED_NAV', b'WORKSHOP_KIT_HASH', b'__AUTHOR_KIT__',
                                 b'H10_COMPOSE', b'{"taskHash":"test"}', b'BEGIN TEST PRIVATE KEY',
                                 b'Authorization: Bearer synthetic-example', b'{"apiKey":"sample-only"}'],
        'private sample': [b'Z87@16', b'{steps: [ {type: "sample"} ]}', b'{"cases":[{"id":"probe"}]}',
                           rb'{"st\u0065ps":[{"id":"synthetic"}]}', rb'{\"steps\":\n[{\"type\":\"sample\"}]}',
                           b'{winCondition:{durationMs:7,type:"hold"}}', b'caseId="synthetic-answer"',
                           b'{"payload":{"expected":{"settlements":1}}}', b'expected:{raw:{probe:7}}',
                           b'sourceMappingURL=data:text/plain,'],
    }
    for reason, values in signals.items():
        for data in values:
            reject(reason, scan, probe, data, True)
            reject('Private signal', cloud['screen'], probe, data, references)
            if reason == 'controlled entry point':
                reject(reason, scan, 'dist/assets/bundle.js', data, False)
    clean = [b'{"steps":{"type":"array"},"cases":[]}', b'{"id":"cozy-home/apple@1"}',
             b'node tools/level.mjs compose my-game@1', b'const empty={steps:[],cases:[]}',
             b'{"id":"toggle@1","inputs":[]}', b'export const slot="author"',
             b'expected: { raw: {}, tolerance: 0, settlements: 1 }', b'nvidia-simready/appliance-toaster-a01@1']
    for data in clean:
        scan(probe, data, True)
        cloud['screen'](probe, data, references)
    print('release boundary controls', refused, 'rejected;', len(clean), 'clean pairs;',
          len(registered), 'protected revisions')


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
