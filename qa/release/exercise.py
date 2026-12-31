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
sys.path.insert(0, str(here))
from evidence import read, digest, write, require
from tool_suites import tools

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
for directory in (project, app, pair / 'source-b'):
    commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=directory, text=True).strip()
    require(commit == receipt['commit'] == meta['origin']['commit'], 'Different source revision')
    clean = json.loads(subprocess.check_output(['node', 'scripts/verify-clean.mjs'], cwd=directory, env=env))
    require(clean['commit'] == commit and clean['content'] == receipt['content'], 'Different source content')
    require(registration(directory) == registered, 'Different registered batch')
out = pair / args.tag
out.mkdir()
utc = lambda: datetime.now(timezone.utc).isoformat()
write(out / 'opening.json', dict(sha256=pin, commit=commit, tag=args.tag, suite=args.suite, batch=registered, started=utc()))
rows = []
failed = {}


groups, command, driver, fresh, extract = tools(
    app=app, pair=pair, a=a, b=b, meta=meta, pin=pin, out=out, tag=args.tag, env=env, rows=rows,
    cover_command=['node', 'qa/camera/run.mjs', 'cover'],
    alternate=lambda v, dest: ['node', 'tools/release-author.mjs', '--version', v, '--out', dest])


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


groups.update(browser=browser, touch=touch)
require(set(groups) == set(suites), 'Incomplete game delivery groups')
for suite in suites:
    if args.suite in ('all', suite):
        collect(suite, groups[suite])
# A missing or changed checkout must not hide the other integrity checks or the failure log.
collect('clean-driver', lambda: final_checkout('clean-driver', project))
collect('clean-build', lambda: final_checkout('clean-build', app))
collect('clean-second', lambda: final_checkout('clean-second', pair / 'source-b'))
collect('archive-a', lambda: final_archive(a))
collect('archive-b', lambda: final_archive(b))
write(out / 'summary.json', dict(sha256=pin, commit=commit, finished=utc(), selected=args.suite,
                                 batch=registered, failed=failed, steps=rows, scope='engineering, same host'))
sys.exit(1 if failed else 0)
