"""Workshop product only. Never approves a release or accepts a game."""
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import subprocess
import sys
from uuid import uuid4

if not __debug__ or sys.version_info < (3, 11):
    raise SystemExit('Use Python 3.11+ without optimization')
sys.path.insert(0, str(Path(__file__).resolve().parent))
from inspection import (ROOT, PLAN, VERSION, registration, checkout, standards, verify_outer,
                        digest, regular, require, read)
from evidence import write
from results import ENGINEERING, STEPS, summarize, receipt

PYTHON = [sys.executable, '-I', '-B', '-X', 'utf8']
COMPONENT = 'qa/workshop/component.mjs'


def environment():
    import xlrd
    require(xlrd.__version__ == '2.0.2', 'Use xlrd==2.0.2')
    npm = os.environ.get('npm_execpath')
    require(npm and os.environ.get('npm_config_user_agent', '').startswith('npm/11.'), 'Use npm 11')
    node = subprocess.check_output(['node', '--version'], cwd=ROOT, text=True).strip()
    require(node.startswith('v24.'), 'Use Node.js 24')
    require((ROOT / 'workshop/node_modules/vite/package.json').is_file(), 'Run npm run setup in the issuer checkout')
    return dict(node=node, npm=os.environ['npm_config_user_agent'], python=sys.version, xlrd=xlrd.__version__)


def external(value, *, new):
    run = Path(os.path.abspath(value))
    require(run.parent.resolve(strict=True) == run.parent and run.parent.is_dir() and
            not run.is_relative_to(ROOT) and not ROOT.is_relative_to(run) and
            not any((p / '.git').exists() for p in run.parents), 'Use a real parent outside any checkout')
    if new:
        require(not os.path.lexists(run), 'Destination exists')
    else:
        require(run.is_dir() and run.resolve(strict=True) == run and not (run / '.git').exists(), 'Invalid run')
    return run


def check_sources(run, opening):
    for base in (ROOT, run / 'source-a', run / 'source-b'):
        require(base.resolve(strict=True) == base and checkout(base) == opening['source'], 'Source drift')
    require(opening['plan'] == digest(PLAN), 'Changed registration')


def reservation(run, version, commit, *, pin=None):
    # An issuer-local reservation is never an approval. Check for known
    # conflicts before creating a batch and bind the bytes after readback.
    marker = run.parent / ('AI-Workshop-v' + version + '.reservation.json')
    owner = dict(target='workshop', version=version, commit=commit)
    if pin is not None:
        require(re.fullmatch('[0-9a-f]{64}', pin), 'Invalid reservation digest')
        try:
            write(marker, dict(**owner, sha256=pin))
        except FileExistsError:
            pass
    if pin is not None or os.path.lexists(marker):
        regular(marker)
        record = read(marker)
        previous = record.pop('sha256')
        require(record == owner and re.fullmatch('[0-9a-f]{64}', previous)
                and (pin is None or previous == pin), 'Different source or bytes reserved for this version')


def browser_version():
    program = """
    import {chromium} from 'playwright'
    const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
    try{console.log(browser.version())}finally{await browser.close()}
    """
    return subprocess.check_output(['node', '--input-type=module', '-e', program],
                                   cwd=ROOT / 'workshop', text=True, timeout=50).strip()


def identify(opening, commit, plan):
    require(opening['target'] == 'workshop' and opening['schema'] == 1 and
            re.fullmatch('[0-9a-f]{32}', opening['batch']) and opening['source']['commit'] == commit
            and opening['plan'] == digest(PLAN) and opening['registration'] == receipt(plan)
            and re.fullmatch(VERSION, opening['version'], re.ASCII), 'Wrong target, commit, version or registration')


def verify(run, commit, trusted):
    require(re.fullmatch('[0-9a-f]{40}', commit) and re.fullmatch('[0-9a-f]{64}', trusted),
            'Provide trusted commit and complete ZIP SHA256')
    require(not (run / 'failure.json').exists(), 'Cannot reuse a failed batch')
    for name in ('opening.json', 'workshop-result.json'):
        regular(run / name)
    plan = registration()
    opening = read(run / 'opening.json')
    identify(opening, commit, plan)
    check_sources(run, opening)
    standard = standards(run, commit, opening['version'])
    meta = verify_outer(run, standard, plan, trusted)
    require(read(run / 'workshop-result.json') == summarize(run, plan, opening, meta),
            'Changed or incomplete workshop evidence')
    check_sources(run, opening)
    print('Verified workshop package and engineering evidence only.', trusted)


class Execution:
    def __init__(self, run, opening):
        self.run = run
        self.opening = opening
        self.rows = []
        self.checks = run / 'checks'
        self.logs = run / 'logs'
        self.logs.mkdir()
        self.checks.mkdir()
        # Read the executable via the OS mapping before copying the child
        # environment. On Windows the plain dict only has upper-case keys.
        self.npm_cli = os.environ['npm_execpath']
        self.env = {k: v for k, v in os.environ.items() if k.upper() not in {
            'NODE_PATH', 'NODE_OPTIONS', 'WORKSHOP_BROWSER_PATH', 'WORKSHOP_APPROVED_NAV',
            'WORKSHOP_APPROVED_ORIGIN', 'CATALOG', 'LEVELS', 'LEVEL_BUDGET', 'KIT_HASH', 'ATTEMPT'}}
        self.env.update(GIT_OPTIONAL_LOCKS='0', GIT_TERMINAL_PROMPT='0', GIT_NO_REPLACE_OBJECTS='1',
                        WORKSHOP_PYTHON=sys.executable, NO_COLOR='1')
        self.env.setdefault('WORKSHOP_NPM_CACHE', str(ROOT / '.cache/npm'))

    def step(self, key, cwd, *args):
        require(STEPS[len(self.rows)] == key, 'Unexpected step ' + key)
        path = self.logs / (key.replace(':', '-') + '.log')
        now = lambda: datetime.now(timezone.utc).isoformat()
        cmd = [str(arg) for arg in args]
        started = now()
        print(started, key, flush=True)
        with path.open('xb') as log:
            proc = subprocess.run(cmd, cwd=cwd, env=self.env, stdin=subprocess.DEVNULL,
                                  stdout=log, stderr=subprocess.STDOUT)
        self.rows.append(dict(batch=self.opening['batch'], step=key, command=cmd,
                              exit=proc.returncode, started=started, ended=now(), output=digest(path)))
        require(proc.returncode == 0, f'{key} exited {proc.returncode}. See {path}')

    def npm(self, key, cwd, name, *args):
        self.step(key, cwd, 'node', self.npm_cli, 'run', name, *(['--', *args] if args else []))

    def build(self, side):
        source = self.run / ('source-' + side)
        destination = self.run / ('build-' + side)
        destination.mkdir()
        self.step('clone-' + side, ROOT, 'git', 'clone', '--quiet', '--no-local', '--no-hardlinks',
                  '--single-branch', '--branch', 'main', '--template=' + str(self.run / 'empty'),
                  '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true', '--', ROOT, source)
        self.step('detach-' + side, source, 'git', 'remote', 'remove', 'origin')
        require(not subprocess.check_output(['git', 'remote'], cwd=source) and
                checkout(source, pristine=True) == self.opening['source'], 'Not an independent checkout')
        for task in ('setup', 'check', 'build'):
            self.npm(task + '-' + side, source, task)
        self.step('standard-' + side, source / 'workshop', 'node', '../' + COMPONENT, 'standard',
                  self.opening['version'], destination / 'standard')

    def exercise(self, standard):
        source = self.run / 'source-a'
        kit = self.checks / '独立 工坊'
        for name in ENGINEERING:
            args = []
            if name in ('test', 'test:observe', 'test:desk'):
                args = ['--maxWorkers=1', '--reporter=json',
                        '--outputFile=' + str(self.checks / (name.replace(':', '-') + '.json'))]
            self.npm(name, source, name, *args)
        self.step('inventory', source, 'node', 'qa/release/test-inventory.mjs', self.checks)
        self.step('protections', source, *PYTHON, 'qa/workshop/test_release.py')
        self.step('guards', source, 'node', 'qa/workshop/guards.mjs')
        self.step('tools', ROOT, *PYTHON, 'qa/workshop/authoring.py', self.run, standard['sha256'])
        self.step('discovery', source, 'node', 'qa/author/asset-discovery.mjs', kit / 'author')
        for task in ['rebuild', 'reopen']:
            self.step(task, source, 'node', 'reference-library/checks/' + task + '.mjs', kit)
        self.step('applications', source, 'node', 'reference-library/checks/portable.mjs', kit,
                  self.checks / 'applications')
        self.step('practice', source, 'node', 'qa/workshop/practice.mjs', kit)
        self.step('offline', source, 'node', 'qa/workshop/offline.mjs', kit, self.checks / 'offline')


def release(version, run, env):
    require(re.fullmatch(VERSION, version, re.ASCII), 'Invalid version')
    plan = registration()
    source = checkout(ROOT)
    subprocess.run(['node', 'scripts/verify-source.mjs'], cwd=ROOT, check=True)
    reservation(run, version, source['commit'])
    env['edge'] = browser_version()
    opening = dict(schema=1, target='workshop', batch=uuid4().hex, version=version,
                   source=source, plan=digest(PLAN), registration=receipt(plan), environment=env)
    identify(opening, source['commit'], plan)
    run.mkdir()
    write(run / 'opening.json', opening)
    job = Execution(run, opening)
    try:
        (run / 'empty').mkdir()
        for side in 'ab':
            job.build(side)
        check_sources(run, opening)
        component = standards(run, source['commit'], version)
        for side in 'ab':
            job.step('complete-' + side, run / ('source-' + side), 'node', COMPONENT, 'complete',
                     version, run / ('build-' + side))
        pin = digest(run / 'build-a' / ('AI-Workshop-v' + version + '.zip'))
        meta = verify_outer(run, component, plan, pin, job.checks / '独立 工坊')
        reservation(run, version, source['commit'], pin=pin)
        job.exercise(component)
        write(job.logs / 'steps.json', job.rows)
        check_sources(run, opening)
        require(standards(run, source['commit'], version) == component, 'Changed component')
        require(verify_outer(run, component, plan, pin) == meta, 'Changed workshop')
        result = summarize(run, plan, opening, meta)
        check_sources(run, opening)
        reservation(run, version, source['commit'], pin=pin)
        write(run / 'workshop-result.json', result)
    except BaseException as exc:
        write(run / 'failure.json', dict(batch=opening['batch'], error=repr(exc), steps=job.rows))
        raise
    print('Workshop engineering checks complete. Independent review and approval pending.', pin)


def main(args):
    usage = 'release:workshop -- <version> <new external run> or verify:workshop -- <commit> <sha256> <run>'
    if len(args) == 3 and args[0] == 'release':
        release(args[1], external(args[2], new=True), environment())
    elif len(args) == 4 and args[0] == 'verify':
        environment()
        verify(external(args[3], new=False), args[1], args[2])
    else:
        raise SystemExit(usage)


if __name__ == '__main__':
    main(sys.argv[1:])
