"""Run tool checks against two pre-verified components. No product approval here."""
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'author'), str(HERE.parent / 'release')]
from evidence import read, write, digest, require
from tool_suites import tools


def validate_tools(out, plan, pin, batch_id):
    report = read(out / 'summary.json')
    require(report['standard'] == pin and report['failed'] == {} and report['partial'] is False, 'Tool verification failed')
    require(report['batch'] == batch_id and batch_id, 'Different workshop batch')
    require(report['completed'] == list(plan['toolGroups']), 'Missing tool groups')
    expected = [job for jobs in plan['toolGroups'].values() for job in jobs]
    require(len(set(expected)) == len(expected) and report['steps'] == expected, 'Wrong tool steps')
    for key in expected:
        row = read(out / (key + '.json'))
        status = int(key in plan['expectedRejections'])
        require(row['batch'] == batch_id and row['id'] == key and row['argv'] and
                row['exit'] == row['expected'] == status and
                row['sha256'] == digest(out / (key + '.log')), 'Invalid tool evidence ' + key)


def exercise(app, a, b, out, pin, tag, alternate, *, selected=None, batch_id=None):
    batch_id = batch_id or tag
    plan = read(HERE / 'plan.json')
    meta = read(a / 'build.json')
    archive = 'AI-Level-Authoring-v' + meta['version'] + '.zip'
    require(meta == read(b / 'build.json') and digest(a / archive) == digest(b / archive)
            == meta['sha256'] == pin, 'Mixed author components')
    out.mkdir()
    steps, completed, failed = [], [], {}
    env = {k: v for k, v in os.environ.items() if k.upper() not in {
        'NODE_PATH', 'NODE_OPTIONS', 'LEVELS', 'CATALOG', 'LEVEL_BUDGET', 'ATTEMPT', 'KIT_HASH',
        'WORKSHOP_APPROVED_NAV', 'WORKSHOP_APPROVED_ORIGIN', 'WORKSHOP_BROWSER_PATH'}}
    env.update(NPM_CONFIG_OFFLINE='true', GIT_TERMINAL_PROMPT='0', GIT_OPTIONAL_LOCKS='0')
    groups, *_ = tools(app=app, pair=out.parent, a=a, b=b, meta=meta, pin=pin, out=out, tag=tag,
                       env=env, rows=steps, alternate=alternate,
                       cover_command=['node', 'qa/workshop/cover.mjs'], batch_id=batch_id)
    require(set(groups) == set(plan['toolGroups']), 'Wrong workshop group inventory')
    for key in selected if selected is not None else plan['toolGroups']:
        try:
            groups[key]()
            completed.append(key)
        except Exception as exc:
            failed[key] = repr(exc)
            print('FAILED', key, failed[key], flush=True)
    write(out / 'summary.json', dict(standard=pin, batch=batch_id, completed=completed, failed=failed,
          steps=[r['id'] for r in steps], partial=selected is not None))
    require(not failed, 'Failed groups ' + repr(failed))
    if selected is None:
        validate_tools(out, plan, pin, batch_id)


if __name__ == '__main__':
    run, pin = Path(sys.argv[1]).resolve(strict=True), sys.argv[2]
    app = run / 'source-a'
    a, b = (run / ('build-' + side) / 'standard' for side in 'ab')
    require(read(a / 'build.json')['state'] == 'built-pending-review', 'Requires a pending standard component')
    batch_id = read(run / 'opening.json')['batch']
    exercise(app, a, b, run / 'checks' / 'tools', pin, 'ws-' + batch_id[:24],
             lambda v, dest: ['node', '../qa/workshop/component.mjs', 'standard', v, dest], batch_id=batch_id)
