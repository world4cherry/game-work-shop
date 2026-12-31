"""Independent workshop readback. Only trusted checkout code runs here."""
import json
from pathlib import Path
import re
import subprocess
import sys
from zipfile import ZipFile

if not __debug__:
    raise SystemExit('Verification requires assertions')

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LIBRARY = ROOT / 'reference-library'
sys.path[:0] = [str(HERE.parent / 'release'), str(HERE.parent / 'author'), str(LIBRARY / 'checks')]
from evidence import digest, hash_bytes, require, read
import verify as author
from unpack import inspect_zip

VERSION = r'(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-rc\.[1-9]\d*)?'
PLAN = HERE / 'plan.json'
COMPONENT = HERE / 'component.mjs'


def registration():
    plan = read(PLAN)
    require(plan['target'] == 'workshop' and plan['schema'] == 1, 'Wrong registration')
    for name, pin in plan['sources'].items():
        require(digest(ROOT / name) == pin, 'Review new source inventory before release: ' + name)
    index = read(LIBRARY / 'case-index.json')
    expected = plan['inventory']
    keys = {c['id'] + '@' + str(c['version']) for c in read(ROOT / 'workshop/contracts/registry.json')}
    require(len(keys) == expected['capabilities'] and index['byCapability'].keys() == keys and
            all(index['byCapability'].values()), 'Missing capability examples')
    require(len(index['examples']) == expected['primary'] and len(index['supplements']) == expected['supplements']
            and len(index['applications']['examples']) == expected['applications'], 'Teaching inventory')
    require(set(plan['gameOnly']) == {'browser', 'touch'} and not set(plan['toolGroups']).intersection(
            plan['gameOnly']) and len(plan['toolGroups']) == 12, 'Invalid tool group registration')
    return plan


def checkout(path, pristine=False):
    args = ['node', COMPONENT, 'inspect', path]
    if pristine:
        args.append('pristine')
    return json.loads(subprocess.check_output(args, cwd=ROOT))


def library_identity():
    # ROOT was compared byte for byte with the trusted Git tree. Restrict the
    # inventory to tracked inputs; do not take a file list from the archive.
    names = subprocess.check_output(['git', '--no-replace-objects', 'ls-tree', '-rz', '--name-only',
                                     'HEAD', '--', '.'], cwd=LIBRARY).decode().split('\0')
    return hash_bytes(''.join(digest(LIBRARY / name) + '  ' + name + '\n'
                              for name in sorted(n for n in names if n)).encode())


def regular(path):
    require(path.is_file() and path.resolve(strict=True) == path and path.stat().st_nlink == 1,
            'Expected a single regular file: ' + str(path))


def standards(run, commit, version):
    require(re.fullmatch(VERSION, version, re.ASCII), 'Wrong release version')
    pair = []
    for side in 'ab':
        base = run / ('build-' + side) / 'standard'
        for name in ('build.json', 'SHA256SUMS', 'AI-Level-Authoring-v' + version + '.zip'):
            regular(base / name)
        require(read(base / 'build.json')['version'] == version, 'Wrong standard version')
        pair.append(author.verify(base, commit, True))
    (a, first), (b, second) = pair
    require(a == b, 'Different standard metadata')
    author.compare(first, second)
    return a


def sources(base, actual, version):
    # Independent raw-source comparison, including every parent revision. A
    # deterministic rebuild of the transformed files is an additional check.
    def original(name, source):
        require(actual[name] == digest(source), 'Source mismatch: ' + name)

    for name in ['README.md', 'AGENTS.md']:
        original(name, LIBRARY / 'delivery' / (name + '.template'))
    for p in ['README.md', *(row['file'] for row in read(LIBRARY / 'art-resources/sources.json'))]:
        original('art-resources/' + p, LIBRARY / 'art-resources' / p)
    index = read(LIBRARY / 'case-index.json')
    for row in index['examples']:
        for rev in range(1, row['revision'] + 1):
            folder = row['id'] + '/' + ('' if rev == row['revision'] else f'revisions/{rev}/')
            for path in ('example/level.json', 'example/layout.json', 'verification/solution.json',
                         'verification/acceptance.json'):
                original('reference-library/' + folder + path, LIBRARY / folder / path)
    # Derivation runs from the verifier checkout. The standard tree is read
    # as inert files; it is never a module root or a process working directory.
    tree = base / 'standard' / ('AI-Level-Authoring-v' + version)
    expected = json.loads(subprocess.check_output(['node', COMPONENT, 'derive', tree], cwd=ROOT))
    delivered = {p: h for p, h in actual.items() if p.startswith(('art-resources/', 'reference-library/'))}
    require(expected.keys() == delivered.keys(), 'Unregistered or missing outer files')
    for path in expected:
        require(expected[path] == delivered[path], 'Derived file mismatch: ' + path)


def verify_outer(run, standard, plan, trusted, extract=None):
    version = standard['version']
    require(re.fullmatch('[0-9a-f]{64}', trusted), 'Expected independent ZIP digest')
    name = 'AI-Workshop-v' + version + '.zip'
    a, b = (run / ('build-' + s) for s in 'ab')
    for base in (a, b):
        require({f.name for f in base.iterdir()} == {'standard', name, 'build.json', 'SHA256SUMS'},
                'Unexpected workshop distribution files')
        for item in (name, 'build.json', 'SHA256SUMS'):
            regular(base / item)
        require((base / 'SHA256SUMS').read_bytes() == (trusted + '  ' + name + '\n').encode(),
                'External digest mismatch')
    author.compare(a / name, b / name)
    meta = read(a / 'build.json')
    with ZipFile(a / name) as z:
        expected = dict(version=version, state='built-pending-review', origin=standard['origin'],
                        libraryInputs=library_identity(), standard=standard['sha256'],
                        contents=hash_bytes(z.read('CONTENTS.sha256')), files=len(z.infolist()),
                        bytes=(a / name).stat().st_size, sha256=trusted, **plan['inventory'])
    require(meta == read(b / 'build.json') == expected, 'Unexpected identity or scope')
    actual = inspect_zip(a, meta, trusted)
    sources(a, actual, version)
    if extract:
        inspect_zip(a, meta, trusted, extract)
    return meta
