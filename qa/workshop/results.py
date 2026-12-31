"""Reconcile a single execution with its frozen tests, not with its success count."""
from collections import Counter
import json
import re
from inspection import LIBRARY, digest, read, regular, require, hash_bytes
from authoring import validate_tools

ENGINEERING = ('test', 'test:observe', 'test:desk', 'test:integration', 'test:foundation',
               'test:author', 'test:release', 'test:clean', 'test:dual', 'test:browser', 'test:handoff')
STEPS = ([f'{task}-{side}' for side in 'ab' for task in ('clone', 'detach', 'setup', 'check', 'build', 'standard')]
         + ['complete-a', 'complete-b', *ENGINEERING, 'inventory', 'protections', 'guards', 'tools',
            'discovery', 'rebuild', 'reopen', 'applications', 'practice', 'offline'])


def receipt(value):
    return hash_bytes(json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode())


def logs(run, batch):
    directory = run / 'logs'
    regular(directory / 'steps.json')
    rows = read(directory / 'steps.json')
    require([row['step'] for row in rows] == STEPS, 'Incomplete or reordered steps')
    paths = {'steps.json'}
    for row in rows:
        require(row['batch'] == batch and row['exit'] == 0 and row['command'], 'Wrong step identity')
        path = directory / (row['step'].replace(':', '-') + '.log')
        regular(path)
        require(digest(path) == row['output'], 'Changed log ' + path.name)
        paths.add(path.name)
    require({f.name for f in directory.iterdir()} == paths, 'Unexpected logs')
    return digest(directory / 'steps.json')


def installation(root, contents):
    """Only author projects and generated output may change during the run."""
    manifest = root / 'CONTENTS.sha256'
    regular(manifest)
    require(digest(manifest) == contents, 'Wrong installation manifest')
    files = {}
    for path in root.rglob('*'):
        rel = path.relative_to(root).as_posix()
        require(not path.is_symlink() and (not path.is_dir() or path.resolve(strict=True) == path),
                'Linked installation path ' + rel)
        if path == manifest or path.is_dir() or rel.startswith(('author/projects/', 'author/output/')):
            continue
        regular(path)
        files[rel] = digest(path)
    actual = ''.join(f'{pin}  {name}\n' for name, pin in sorted(files.items())).encode()
    require(actual == manifest.read_bytes(), 'Installation changed during verification')


def scenes():
    index = read(LIBRARY / 'case-index.json')
    original = {r['code']: r['verification']['expectedSettlements'] for r in index['examples']}
    for entry in index['examples'] + index['supplements']:
        cases = original[entry.get('base', entry['code'])]
        require(cases and 'solve' not in cases, 'Invalid lesson tests')
        yield entry['code'], entry['id'], entry['revision'], entry['seed'], dict(cases, solve=1)
    yield 'practice', 'ws-switch-check', 2, 9311, {'wrong-key': 0, 'solve': 1}


def replay(project, identity, tests):
    folders = list((project / 'evidence').glob('replay-*'))
    require(len(folders) == 1, 'Need exactly one replay per project ' + project.name)
    path = folders[0] / 'summary.json'
    regular(path)
    summary = read(path)
    expected = Counter((m, c) for m in ['mouse', 'touch'] for c in tests)
    rows = summary['cases']
    require(summary['errors'] == [] and Counter((r['mode'], r['caseId']) for r in rows) == expected,
            'Missing, repeated or failed replay ' + project.name)
    pins = [digest(path)]
    for row in rows:
        require([row['id'], row['revision'], row['seed']] == identity and row['result'] == '通过'
                and not row['code'], 'Wrong replay identity')
        file = project / row['path']
        require(file.parent == path.parent and re.fullmatch(r'case-\d+\.json', file.name), 'Bad case path')
        regular(file)
        trial = read(file)
        require([trial['levelId'], trial['revision'], trial['seed']] == identity and
                trial['caseId'] == row['caseId'] and trial['result'] == '通过' and
                trial['device'].endswith(' ' + row['mode']) and not trial.get('errorCode') and
                not trial.get('failures') and
                trial['actual']['settlements'] == tests[row['caseId']], 'Wrong outcome ' + row['caseId'])
        pins.append(digest(file))
    require(len(set(r['path'] for r in rows)) == len(rows), 'Reused case records')
    return receipt(pins)


def export_files(directory, key, isolated):
    manifest = read(directory / 'manifest.json')
    files = {f['path']: f for f in manifest['files']}
    require(manifest['key'] == key and len(files) == len(manifest['files']) and
            {'game.html', 'start.mjs', 'site/index.html'} <= files.keys(), 'Bad export ' + key)
    actual = {p.relative_to(directory).as_posix() for p in directory.rglob('*') if p.is_file()}
    require(actual == {'manifest.json', *files}, 'Unlisted export content ' + key)
    for name, row in files.items():
        path = directory / name
        regular(path)
        require((name in ('game.html', 'start.mjs') or name.startswith('site/')) and
                not re.search('reference-library|art-resources|selfcheck|solution|acceptance|evidence|'
                              'node_modules|projects/|\\.xls$', name, re.I), 'Leaked content ' + name)
        require(path.stat().st_size == row['bytes'] and digest(path) == row['sha256'], 'Changed export ' + name)
    player = isolated / 'game.html'
    regular(player)
    require(list(isolated.iterdir()) == [player] and digest(player) == files['game.html']['sha256'],
            'Not an isolated player')
    return digest(directory / 'manifest.json'), digest(player)


def player_checks(run, plan):
    checks, log = run / 'checks', run / 'logs'
    root = checks / '独立 工坊' / 'author'
    rows, counts = {}, Counter()
    for code, ident, revision, seed, tests in scenes():
        key = f'{ident}@{revision}'
        output = root / 'output' / ident / str(revision)
        proof = replay(root / 'projects' / ident, [ident, revision, seed], tests)
        manifest, html = export_files(output, key, checks / 'offline' / code)
        rows[code] = dict(key=key, cases=2 * len(tests), replay=proof, manifest=manifest, html=html)
        if code != 'practice':
            counts.update(mouse=len(tests), touch=len(tests))
    require(counts == plan['replays'], 'Wrong replay count')

    def matches(job, pattern):
        text = (log / (job + '.log')).read_text('utf-8')
        require(not re.search('^FAIL ', text, re.M), 'Failed job ' + job)
        return re.findall(pattern, text, re.M)

    lessons = {k: v for k, v in rows.items() if k != 'practice'}
    require(matches('rebuild', r'^PASS (\S+) (\S+) (\d+) ') ==
            [(k, v['key'], str(v['cases'])) for k, v in lessons.items()], 'Wrong rebuild inventory')
    require(matches('reopen', r'^PASS (\S+) html \+ site$') == list(lessons), 'Missing site or HTML')
    require(matches('practice', r'^PASS practice (\S+) (\w+) ') ==
            [(rows['practice']['key'], rows['practice']['manifest'])], 'Missing tool practice')
    require(matches('offline', r'^OFFLINE (\S+) (\w+)$') ==
            [(k, v['html']) for k, v in rows.items()], 'Missing offline starts')
    return rows


def applications(run):
    index = read(LIBRARY / 'case-index.json')
    labels = [entry['code'] + '-' + suffix for entry in index['applications']['examples']
              for suffix in ('original', 'edit')]
    log = (run / 'logs/applications.log').read_text('utf-8')
    require(re.findall(r'^PASS (\S+) \d+$', log, re.M) == labels, 'Incomplete application variants')
    result = {}
    for label in labels:
        root = run / 'checks/applications'
        report, image = root / (label + '.json'), root / (label + '.png')
        regular(report)
        regular(image)
        data = read(report)
        require(not data['errors'] and data['requests'] and image.stat().st_size, 'Bad application ' + label)
        result[label] = [digest(report), digest(image)]
    return result


def summarize(run, plan, opening, meta):
    checks = run / 'checks'
    installation(checks / '独立 工坊', meta['contents'])
    validate_tools(checks / 'tools', plan, meta['standard'], opening['batch'])
    discovery = read(run / 'logs/discovery.log')
    require(discovery['ok'] and discovery['projects'] == 0 and
            discovery['commands']['source'] > 0 and discovery['commands']['package'] > 0 and
            discovery['models'] > 0 and discovery['drivable'] > 0 and
            discovery['manifest'] == digest(checks / '独立 工坊/author/runtime-manifest.json'), 'Discovery failed')
    inventory = read(checks / 'test-inventory.json')
    for key in ('test', 'test-observe', 'test-desk'):
        require(inventory[key]['report'] == digest(checks / (key + '.json')), 'Wrong engineering test inventory')
    evidence = {}
    for file in (checks / 'tools').iterdir():
        if file.is_file():
            regular(file)
            evidence[file.name] = digest(file)
    return dict(schema=1, target='workshop', scope='engineering-only', state='built-pending-review',
                opening=receipt(opening), batch=opening['batch'], commit=opening['source']['commit'],
                version=opening['version'], sha256=meta['sha256'], standard=meta['standard'],
                steps=logs(run, opening['batch']), tools=receipt(evidence), inventory=receipt(inventory),
                players=player_checks(run, plan), applications=applications(run),
                pending=plan['independentReview'])
