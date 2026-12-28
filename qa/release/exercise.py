"""Run repository-only admission drivers on fresh copies of one paired release."""
import argparse
from datetime import datetime, timezone
import os
import json
from pathlib import Path
import re
import subprocess
import sys

if not __debug__:
    raise SystemExit('Run without -O')
here = Path(__file__).resolve().parent
project = here.parents[1]
sys.path.insert(0, str(project / 'qa/author'))
from evidence import read, digest, unpack, write, verify_tree, require

suites = ('author', 'docs', 'cover', 'browser', 'cli', 'transfer', 'batch', 'handoff',
          'repair', 'framing', 'rehearsal', 'screen', 'desk', 'touch')
cli = argparse.ArgumentParser()
cli.add_argument('pair', type=Path, help='fresh paired release directory')
cli.add_argument('sha256', help='trusted external ZIP digest')
cli.add_argument('tag', help='new evidence subdirectory')
cli.add_argument('--suite', choices=('all', *suites), default='all')
cli.add_argument('--dual', type=Path, help='include verified CT/RT tracks from the same successful run')
args = cli.parse_args()
require(not args.dual or args.suite in ('all', 'browser'), 'Track display requires browser')
require(re.fullmatch(r'[a-z][a-z0-9-]{0,23}', args.tag), 'Unsafe id')
require(re.fullmatch('[0-9a-f]{64}', args.sha256), 'Wrong ZIP digest format')
# Read the registered source inventory and independently pinned workload before
# opening a delivery, even when only one group was requested.
env = {k: v for k, v in os.environ.items() if k.upper() not in {
    'NODE_PATH', 'NODE_OPTIONS', 'LEVELS', 'CATALOG', 'LEVEL_BUDGET', 'ATTEMPT', 'KIT_HASH',
    'WORKSHOP_APPROVED_NAV', 'WORKSHOP_APPROVED_ORIGIN', 'WORKSHOP_BROWSER_PATH'}}
env.update(NPM_CONFIG_OFFLINE='true', GIT_TERMINAL_PROMPT='0', GIT_OPTIONAL_LOCKS='0')


def registration(directory):
    program = """
    import {requireProduction} from './scripts/paths.mjs'
    import {loadProtocol} from './qa/dual/rt-registration.mjs'
    const {scope}=requireProduction()
    const {planHash,protocol}=loadProtocol()
    process.stdout.write(JSON.stringify({scope,planHash,rt:protocol.currentRTplans.current}))
    """
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', program],
                                              cwd=directory, env=env))


registered = registration(project)
members = [row['key'] for row in registered['scope']['entries']]
require(members and registered['scope']['defaultKey'] in members, 'E_NO_PRODUCTION')
pair = args.pair.resolve(strict=True)
require(not (pair.is_relative_to(project) or project.is_relative_to(pair)), 'Use an external workspace')
a, b = [pair / ('build-' + x) for x in 'ab']
receipt = read(pair / 'result.json')
require(digest(pair / 'logs/steps.jsonl') == receipt['steps'], 'Modified build receipts')
meta = read(a / 'build.json')
require(meta == read(b / 'build.json'), 'Mismatched releases')
require(receipt['scope'] == 'engineering' and meta['state'] == 'built-pending-review' and
        meta['origin']['dirty'] is False and meta['origin']['branch'] == 'main' and
        all(meta[k] == receipt[k] for k in ('version', 'bytes', 'files')), 'Wrong release identity')
require(re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?', meta['version']),
        'Unsafe release version')
kit = 'AI-Level-Authoring-v' + meta['version']
archive = a / (kit + '.zip')
pin = args.sha256
require(digest(archive) == digest(b / archive.name) == meta['sha256'] == receipt['sha256'] == pin,
        'Wrong ZIP')
require(meta['contents'] == receipt['contents'], 'Wrong contents')
contents = meta['contents']
app = pair / 'source-a'
shop = app / 'workshop'
for directory in (project, app, pair / 'source-b'):
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=directory, text=True).strip()
    require(commit == receipt['commit'] == meta['origin']['commit'], 'Different source revision')
    clean = json.loads(subprocess.check_output(['node', 'scripts/verify-clean.mjs'], cwd=directory, env=env))
    require(clean['commit'] == commit and clean['content'] == receipt['content'], 'Different source content')
    require(registration(directory) == registered, 'Different registered batch')
out = pair / args.tag
out.mkdir()
python = [sys.executable, '-I', '-B', '-X', 'utf8']
utc = lambda: datetime.now(timezone.utc).isoformat()
write(out / 'opening.json', dict(sha256=pin, commit=commit, tag=args.tag, suite=args.suite, batch=registered, started=utc()))
rows = []
failed = {}


def command(label, argv, *, cwd=shop, expected=0):
    """Keep exact status, arguments and stdout/stderr, including expected rejections."""
    log = out / (label + '.log')
    print(utc(), label, flush=True)
    t = utc()
    cmd = [str(arg) for arg in argv]
    with log.open('xb') as stream:
        result = subprocess.run(cmd, cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL)
    record = dict(id=label, argv=cmd, started=t, finished=utc(), expected=expected,
                  exit=result.returncode, sha256=digest(log))
    rows.append(record)
    write(out / (label + '.json'), record)
    require(result.returncode == expected, f'{label} exit {result.returncode}, expected {expected}')
    return log


def driver(label, script, *params):
    return command(label, ['node', '--import', 'tsx', 'experiments/' + script + '.mjs', *params])


def fresh(label):
    root = out / ('空包 ' + label)
    inventory = unpack(archive, pin, root)
    require(inventory['CONTENTS.sha256'] == contents, 'Modified installation')
    require(not any((d / '.git').exists() for d in [root, out, pair]), 'Checkout in delivery workspace')
    return root


def screen():
    # Trust only the already verified pair. The administrator process does not read the release receipt.
    result = command('screen', [*python, 'experiments/check-r11-cloud.py', archive])
    audit = read(result)
    catalog = app / 'art-review/catalog/assets.json'
    require(digest(catalog) == read(shop / 'tools/intake-pins.json')['assets.json'], 'Changed model catalog')
    expected = {row['sha256'] for row in read(catalog)['assets']}
    require(expected and audit['sha256'] == pin and audit['entries'] == meta['files'] and
            audit['counts']['glb'] == len(expected) and audit['knownByteMatches'] == 0, 'Archive screening')

    def probe(label, zip_pin, contents_pin, expected, stage):
        log = command(label, ['node', shop / 'experiments/r11-cloud-probe.mjs', a, meta['version'],
                              zip_pin, contents_pin, meta['bytes'], meta['files']], cwd=out, expected=expected)
        path, status = log.read_text(encoding='utf8').strip().split()
        require(status == stage and re.fullmatch(r'r11-probe-[a-zA-Z0-9_-]+/report.json', path), 'Probe record')
        record = read(out / path)
        require(record['stage'] == stage and record['assignmentIssued'] is False and
                record['hostIsolation'] == 'unverified', 'Probe scope')
        if not expected:
            require(record['staticReady'] and record['treeRechecked'] and
                    record['contentsSha256'] == contents and record['zipSha256'] == pin, 'Static preflight')

    probe('wrong-archive', '0' * 64, contents, 1, 'archive')
    probe('wrong-contents', pin, '0' * 64, 1, 'installation')
    probe('operator', pin, contents, 0, 'complete')


def desk():
    sender, receiver = fresh('desk-source'), fresh('desk-tool')
    folder = out / 'desk'
    path = folder / 'run'
    folder.mkdir()
    driver('desk-submit', 'check-author-45', 'submit', sender, '-', path)

    def item(name):
        plan_pin = (path / (name + '.pin')).read_text('utf8')
        require(digest(path / (name + '.json')) == plan_pin, 'Desk plan identity')
        return dict(id=name, title=name, plan='run/' + name + '.json', pin=plan_pin, out='run/' + name + '-run')

    first = item('original')
    config = dict(schemaVersion=1, root=str(receiver), contents=contents, batches=[first])
    write(folder / 'desk.json', config)
    driver('desk-original', 'check-desk-45', 'original', folder)
    driver('desk-revise', 'check-author-45', 'repair', sender, '-', path)
    revised = item('repair')
    revised['from'] = dict(batch='original', key='lab@2')
    # The review database stays independent of the append-only input plans.
    write(folder / 'expanded.json', {**config, 'batches': [first, revised]})
    require(read(folder / 'desk.json') == config, 'Changed desk configuration')
    (folder / 'desk.json').rename(folder / 'initial.json')
    (folder / 'expanded.json').rename(folder / 'desk.json')
    driver('desk-repair', 'check-desk-45', 'repair', folder)
    driver('desk-reopen', 'check-desk-45', 'verify', folder)
    driver('desk-holds', 'check-desk-holds', folder)


def touch():
    root = fresh('touch')
    levels = app / 'production/levels'
    rails = []
    for i, key in enumerate(members):
        ident, revision = key.split('@')
        source = levels / ident / revision
        target = root / 'projects' / ident / 'data/levels' / ident / revision
        target.mkdir(parents=True)
        level = read(source / 'level.json')
        require((level['id'], str(level['revision'])) == (ident, revision), 'Wrong touch revision')
        for name in ('level.json', 'solution.json', 'acceptance.json'):
            (target / name).write_bytes((source / name).read_bytes())
        if level['scene'].get('art'):
            if (source / 'layout.json').is_file():
                (target / 'layout.json').write_bytes((source / 'layout.json').read_bytes())
                command('touch-compose-' + str(i), ['node', 'tools/level.mjs', 'compose', key], cwd=root)
            else:
                # Some accepted sources have finished art without an editable layout.
                (target / 'art.json').write_bytes((source / 'art.json').read_bytes())
                models = target.parents[2] / 'models'
                models.mkdir(exist_ok=True)
                for entry in read(source / 'art.json')['assets']:
                    sha = entry['sha256']
                    require(re.fullmatch('[0-9a-f]{64}', sha), 'Wrong model identity')
                    path = app / 'production/models' / (sha + '.glb')
                    require(digest(path) == sha, 'Wrong model bytes')
                    (models / path.name).write_bytes(path.read_bytes())
            require(digest(target / 'art.json') == digest(source / 'art.json'), 'Wrong composed art')
        if level['scene'].get('orbit') and level['scene'].get('art') and any(
                b['type'] == 'drag' and b.get('rail') for obj in level['objects'] for b in obj.get('behaviors', [])):
            rails.append(key)
    write(out / 'touch-plan.json', dict(keys=members, surfaces=rails, planHash=registered['planHash']))
    driver('touch-inputs', 'r10-input', '--kit', root, out / 'inputs')
    result = read(out / 'inputs/summary.json')
    require(result['ok'] is True and not result['failures'] and result['checked'] == result['keys'] == members
            and result['planHash'] == registered['planHash'] and result['dataRef'] == registered['scope']['dataRef'],
            'Incomplete touch delivery')
    if not rails:
        print('No registered orbit rail with art. Surface sampling does not apply.', flush=True)
        return
    for mode in ('regular', 'immediate', 'short-tap'):
        flags = [] if mode == 'regular' else ['--' + mode]
        driver('surface-' + mode, 'mobile-surfaces', *flags, root, '-', out / mode, *rails)
        samples = read(out / mode / 'run.json')
        widths = [390] if flags else [1280, 390, 360, 430]
        require(samples['kit'] == contents and [(r['key'], r['width']) for r in samples['cases']] ==
                [(key, width) for key in rails for width in widths] and
                all(not r['errors'] and 'failure' not in r for r in samples['cases']), 'Incomplete rail surfaces')


def author():
    tag = args.tag
    command('static', [*python, 'qa/author/run.py', archive, pin, tag], cwd=app)
    run = app / '.cache/ad-qa-runs' / tag
    summary = read(run / 'summary.json')
    require(summary['sha256'] == pin and not summary['failed'], 'Author checks incomplete')
    command('matrix', [*python, 'qa/author/selftest.py', run / '作者 实包'], cwd=app)
    command('audit', [*python, 'qa/author/audit.py', tag, digest(run / 'summary.json')], cwd=app)
    verify_tree(run / '作者 实包', unpack(archive, pin, out / '对照'))


def docs():
    driver('docs', 'author-docs', fresh('docs'), out / 'reading.json', contents)


def extract(label):
    root = out / label
    command('unpack-' + label, [*python, 'experiments/at18-unpack.py', a, b, root])
    return root


def cover():
    root = extract('covers')
    command('cover', ['node', 'qa/camera/run.mjs', 'cover', root], cwd=app)


def browser():
    root = extract('实开')
    if args.dual:
        dual = args.dual.resolve(strict=True)
        result = read(dual / 'result.json')
        linked = dual / 'review/linked.json'
        require(result['passed'] is True and not result['failures'] and result['commit'] == commit
                and result['linked'] == digest(linked), 'Unverified tracks')
        seal = read(dual / 'review/seal.json')
        require(seal['planHash'] == registered['planHash'] and result['scope'] == 'engineering'
                and result['seal'] == digest(dual / 'candidate.json') == seal['candidate']
                and read(dual / 'opened.json')['seal'] == digest(dual / 'review/seal.json'), 'Wrong track batch')
        source = dual / 'src'
        require(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=source, text=True).strip() == commit,
                'Wrong track checkout')
        command('track-source', ['node', 'scripts/verify-clean.mjs'], cwd=source)
        suite = (dual / 'logs/current.log').read_text('utf8').splitlines()[0]
        require(re.fullmatch(r'evidence/suite-[\w-]+', suite), 'Invalid RT suite')
        require(registration(source) == registered and
                digest(source / 'workshop' / suite / 'plan.json') == registered['rt'], 'Invalid RT plan')
        command('browser', ['node', '--import', 'tsx', 'experiments/at18-browser.mjs',
                            root, suite, linked, result['linked']], cwd=source / 'workshop')
        command('track-clean', ['node', 'scripts/verify-clean.mjs'], cwd=source)
    else:
        driver('browser', 'at18-browser', root)
    report = read(root / 'browser/summary.json')
    require(report['ok'] is True and report['zip'] == pin and report['planHash'] == registered['planHash']
            and report['checked'] == members, 'Incomplete AT18')
    if args.dual:
        require([row['key'] for row in report['opened']
                 if row['label'] == 'workbench' and row.get('tracks') is True] == members,
                'Missing track display')


def commands():
    root = fresh('commands')
    command('cli', [*python, 'experiments/check-author-cli.py', root])
    driver('detached', 'check-author-player', root)


def transfer():
    driver('transfer', 'check-author-43', fresh('source'), fresh('recipient'), out / 'transfer')


def batch():
    driver('batch', 'author-batch', fresh('batch'), out / 'batch', contents)


def handoff():
    sender, receiver = fresh('submit'), fresh('review')
    path = out / 'handoff'
    driver('submit', 'check-author-45', 'submit', sender, '-', path)

    def run(phase, name, expected, *tail):
        plan = path / (name + '.json')
        sha = (path / (name + '.pin')).read_text('utf8')
        require(sha == digest(plan), 'Plan digest')
        return command(name + '-' + phase, ['node', 'tools/level.mjs', 'batch', phase, plan, sha,
                         path / (name + '-run'), *tail], cwd=receiver, expected=expected)

    run('run', 'original', 1, '1')
    run('resume', 'original', 1)
    feedback = run('feedback', 'original', 0)
    write(path / 'feedback.json', read(feedback))
    driver('revise', 'check-author-45', 'repair', sender, '-', path)
    run('run', 'repair', 0)
    driver('export', 'check-author-45', 'export', '-', receiver, path)


def repair():
    origin = fresh('return')
    record = out / 'review'
    driver('intake', 'check-author-110', origin, a, record)
    # The wrong version comes from this checkout, never a prior distribution.
    other = out / 'different-version'
    version = '0.0.0-rc.1' if meta['version'] != '0.0.0-rc.1' else '0.0.0-rc.2'
    command('alt', ['node', 'tools/release-author.mjs', '--version', version, '--out', other])
    command('alt-read', [*python, 'experiments/verify-author-zip.py', other])
    ref = read(other / 'build.json')
    require(ref['origin']['commit'] == commit and ref['contents'] != contents, 'Bad version control')
    second = out / '异版'
    unpack(other / ('AI-Level-Authoring-v' + version + '.zip'), ref['sha256'], second)
    driver('repair', 'author-repair', origin, record, fresh('repair'), second, out / 'repair', contents)


def framing():
    driver('framing', 'author-framing', fresh('views'), out / 'views', contents)


def rehearsal():
    path = out / 'rehearsal'
    log = driver('send', 'author-cross', 'rehearse-send', fresh('static'), path,
                 app / 'qa/fixtures/levels', contents)
    pins = re.findall(r'^labHash galleryHash ([0-9a-f]{64}) ([0-9a-f]{64})\s*$', log.read_text('utf8'), re.M)
    require(len(pins) == 1, 'Missing sender pins')
    driver('receive', 'author-cross', 'rehearse-receive', fresh('graphics'), path, contents, *pins[0])


def collect(name, task):
    try:
        task()
    except Exception as error:
        failed[name] = str(error) or type(error).__name__
        print('failed', name, failed[name], flush=True)


def final_checkout(name, directory):
    result = read(command(name, ['node', 'scripts/verify-clean.mjs'], cwd=directory))
    require(result['commit'] == commit and result['content'] == receipt['content'], 'Changed checkout')
    require(registration(directory) == registered, 'Changed registration')


def final_archive(directory):
    require(digest(directory / archive.name) == pin and read(directory / 'build.json') == meta, 'Changed archive')


for suite, task in zip(suites, (author, docs, cover, browser, commands, transfer, batch, handoff, repair, framing,
                                rehearsal, screen, desk, touch), strict=True):
    if args.suite in ('all', suite):
        collect(suite, task)
# A missing or changed checkout must not hide the other integrity checks or the failure log.
collect('clean-driver', lambda: final_checkout('clean-driver', project))
collect('clean-build', lambda: final_checkout('clean-build', app))
collect('clean-second', lambda: final_checkout('clean-second', pair / 'source-b'))
collect('archive-a', lambda: final_archive(a))
collect('archive-b', lambda: final_archive(b))
write(out / 'summary.json', dict(sha256=pin, commit=commit, finished=utc(), selected=args.suite,
                                 batch=registered, failed=failed, steps=rows, scope='engineering, same host'))
sys.exit(1 if failed else 0)
