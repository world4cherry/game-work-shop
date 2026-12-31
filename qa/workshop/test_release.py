"""Isolated controls. The in-memory records here are not release evidence."""
import ast
import os
import subprocess
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from inspection import HERE, ROOT, PLAN, digest, registration, inspect_zip, author
from evidence import write
from tool_suites import tools
from archive import select_original
from results import STEPS, logs, installation, receipt, replay, scenes, export_files, validate_tools
from workflow import Execution, identify, reservation, external, verify


class WorkshopControls(unittest.TestCase):
    def setUp(self):
        (ROOT / '.cache').mkdir(exist_ok=True)
        temp = tempfile.TemporaryDirectory(prefix='issuer-test-', dir=ROOT / '.cache')
        self.addCleanup(temp.cleanup)
        self.area = Path(temp.name).resolve()
        self.plan = registration()

    def test_registered_denominators(self):
        cases = list(scenes())
        self.assertEqual(len(cases), 1 + self.plan['inventory']['primary'] + self.plan['inventory']['supplements'])
        self.assertEqual(self.plan['replays'], dict.fromkeys(['mouse', 'touch'], sum(len(s[4]) for s in cases[:-1])))
        self.assertEqual(len(STEPS), len(set(STEPS)))
        self.assertNotIn('test:acceptance', STEPS)
        self.assertNotIn('qa:dual', STEPS)
        self.assertNotIn('test:play', STEPS)

    def test_schedule_is_workshop_only(self):
        # Intercept every external process, including clone. Check planned
        # invocations without either constructing a release or minting a result.
        opening = dict(version='1.0.0-rc.1', source=dict(commit='b' * 40), batch='test')
        # Feed the process environment before Execution snapshots it. Directly
        # editing job.env would mask the upper-case keys used by Windows.
        npm_cli = str(self.area / 'node tools' / 'npm-cli.js')
        with patch.dict(os.environ, npm_execpath=npm_cli):
            job = Execution(self.area, opening)
        with patch('workflow.subprocess.run', return_value=subprocess.CompletedProcess([], 0)), \
                patch('workflow.subprocess.check_output', return_value=b''), \
                patch('workflow.checkout', return_value=opening['source']):
            for side in 'ab':
                job.build(side)
            for side in 'ab':
                job.step('complete-' + side, self.area, 'mock')
            job.exercise({'sha256': '0' * 64})
        self.assertEqual([r['step'] for r in job.rows], STEPS)
        calls = {r['step']: r['command'] for r in job.rows}
        for side in 'ab':
            self.assertIn('--no-local', calls['clone-' + side])
            self.assertIn('--no-hardlinks', calls['clone-' + side])
            self.assertIn('standard', calls['standard-' + side])
            for task in ('setup', 'check', 'build'):
                self.assertEqual(calls[task + '-' + side], ['node', npm_cli, 'run', task])
        self.assertEqual(calls['test'][:4], ['node', npm_cli, 'run', 'test'])
        self.assertEqual(calls['test:handoff'][-1], 'test:handoff')
        self.assertEqual(calls['tools'][-1], '0' * 64)
        for name in ('rebuild', 'reopen', 'practice'):
            self.assertEqual(calls[name][-1], str(job.checks / '独立 工坊'))
        excluded = {'--candidate', 'qa:dual', 'test:play', 'test:acceptance', 'release:author'}
        self.assertFalse(any(excluded.intersection(cmd) for cmd in calls.values()))
        self.assertFalse((self.area / 'workshop-result.json').exists())

    def test_preserve_game_groups(self):
        # Exercise's two game tasks are bound only after requireProduction
        # and loadProtocol have succeeded. Never run the production CLI here.
        tree = ast.parse((HERE.parent / 'release/exercise.py').read_bytes())
        order = next(ast.literal_eval(stmt.value) for stmt in tree.body if isinstance(stmt, ast.Assign)
                     and getattr(stmt.targets[0], 'id', None) == 'suites')
        registered = ('author', 'docs', 'cover', 'browser', 'cli', 'transfer', 'batch', 'handoff',
                      'repair', 'framing', 'rehearsal', 'screen', 'desk', 'touch')
        self.assertEqual(order, registered)
        groups, *_ = tools(app=ROOT, pair=self.area, a=self.area, b=self.area, pin='mock', out=self.area,
                           meta=dict(version='1.0.0', contents='mock'), tag='test', rows=[], env={},
                           alternate=None, cover_command=[])
        self.assertEqual(list(groups), [s for s in order if s not in ('browser', 'touch')])
        self.assertEqual(list(groups), list(self.plan['toolGroups']))

    def test_reject_game_or_stale_plan(self):
        opening = dict(target='workshop', schema=1, batch='a' * 32, source={'commit': 'c' * 40}, version='1.0.0',
                       plan=digest(PLAN), registration=receipt(self.plan))
        identify(opening, 'c' * 40, self.plan)
        for key, value in [('target', 'game'), ('batch', ''), ('version', '01.0.0'), ('version', '1.0.0-rc.0'),
                           ('source', {'commit': 'b' * 40}), ('plan', 'wrong'), ('registration', 'wrong')]:
            with self.assertRaises(AssertionError, msg=key):
                identify({**opening, key: value}, 'c' * 40, self.plan)

    def test_invalid_paths_and_failed_runs(self):
        with self.assertRaises(AssertionError):
            external(self.area / 'new', new=True)
        write(self.area / 'failure.json', {'test': True})
        with self.assertRaisesRegex(AssertionError, 'failed batch'):
            verify(self.area, '0' * 40, '1' * 64)

    def test_reservation_and_withdrawal(self):
        run = self.area / 'trial'
        run.mkdir()
        archive = run / 'AI-Workshop-v1.0.0.zip'
        with ZipFile(archive, 'x') as z:
            z.writestr('test.txt', 'isolated mock')
        pin = digest(archive)
        reserve = lambda **opts: reservation(run, '1.0.0', 'c' * 40, **opts)
        reserve()
        self.assertFalse(list(self.area.glob('*.reservation.json')))
        reserve(pin=pin)
        reserve(pin=pin)
        reserve()
        with self.assertRaises(AssertionError):
            reserve(pin='1' * 64)
        with self.assertRaises(AssertionError):
            reservation(self.area / 'untouched', '1.0.0', 'd' * 40)
        self.assertFalse((self.area / 'untouched').exists())
        result = dict(target='workshop', version='1.0.0', batch='test', sha256=pin, commit='c' * 40,
                      scope='engineering-only', state='built-pending-review', pending=self.plan['independentReview'])
        mock = dict(**result, decision='approved', owner='test-only', issued='test', channel='isolated',
                    authorization='fixture', reviews=dict.fromkeys(result['pending'], 'fixture'))
        choose = lambda decision: select_original(run, result, decision, 'isolated')
        self.assertIsNone(choose(None))
        for key, value in [('target', 'game'), ('channel', 'other'), ('batch', 'different'), ('owner', ''),
                           ('decision', 'withdrawn'), ('reviews', {}), ('version', '1.1.0'), ('sha256', 'bad')]:
            with self.assertRaises(AssertionError, msg=key):
                choose({**mock, key: value})
        with ZipFile(choose(mock)) as z:
            self.assertEqual(z.read('test.txt'), b'isolated mock')
        archive.write_bytes(b'changed')
        with self.assertRaisesRegex(AssertionError, 'Replaced'):
            choose(mock)

    def test_nested_or_unknown_bytes(self):
        folder = self.area
        (folder / 'standard').mkdir()
        with ZipFile(folder / 'standard/AI-Level-Authoring-v1.0.0.zip', 'x') as z:
            z.writestr('README.md', b'original')
        file = folder / 'AI-Workshop-v1.0.0.zip'
        for bad, reason in [({'author/README.md': b'swapped'}, 'E_NESTED'),
                            ({'private.md': b'x'}, 'E_SCOPE'),
                            ({'author/readme.md': b'x'}, 'E_COUNT'),
                            ({'reference-library/checks/answer.js': b'x'}, 'E_LEAK'),
                            ({'../outside': b'x'}, 'E_PATH')]:
            files = {'author/README.md': b'original', **bad}
            with ZipFile(file, 'w') as z:
                for name, data in files.items():
                    z.writestr(name, data)
            report = dict(version='1.0.0', files=len(files), sha256=digest(file),
                          standard=digest(folder / 'standard/AI-Level-Authoring-v1.0.0.zip'))
            with self.assertRaisesRegex(ValueError, reason):
                inspect_zip(folder, report, digest(file))
        with self.assertRaises(AssertionError):
            author.allowed('reference-library/verification/solution.json')
        self.assertFalse((folder / 'outside').exists())

    def test_step_inventory_and_replacement(self):
        folder = self.area / 'logs'
        folder.mkdir()
        rows = []
        for key in STEPS:
            log = folder / (key.replace(':', '-') + '.log')
            log.write_text('mock', encoding='utf-8')
            rows.append(dict(step=key, batch='mock', command=['mock'], exit=0, output=digest(log)))
        path = folder / 'steps.json'
        write(path, rows)
        self.assertEqual(logs(self.area, 'mock'), digest(path))
        with self.assertRaisesRegex(AssertionError, 'identity'):
            logs(self.area, 'another')
        for change in (rows[:-1], [rows[0]] + rows, list(reversed(rows))):
            path.unlink()
            write(path, change)
            with self.assertRaisesRegex(AssertionError, 'steps'):
                logs(self.area, 'mock')
        path.unlink()
        write(path, rows)
        log.write_text('replacement', encoding='utf-8')
        with self.assertRaisesRegex(AssertionError, 'Changed log'):
            logs(self.area, 'mock')

    def test_partial_tool_group_cannot_pass(self):
        path = self.area / 'summary.json'
        write(path, dict(standard='mock', partial=True, failed={}, completed=list(self.plan['toolGroups'])))
        with self.assertRaisesRegex(AssertionError, 'Tool verification'):
            validate_tools(self.area, self.plan, 'mock', 'run')
        path.unlink()
        write(path, dict(standard='mock', partial=False, failed={}, batch='earlier', completed=list(self.plan['toolGroups'])))
        with self.assertRaisesRegex(AssertionError, 'Different workshop batch'):
            validate_tools(self.area, self.plan, 'mock', 'run')

    def test_missing_touch_wrong_settlement_or_timeout(self):
        case = self.area / 'evidence/replay-local'
        rows = []
        for i, mode in enumerate(['mouse', 'touch']):
            entry = dict(id='x', revision=1, seed=12, mode=mode, caseId='solve', result='通过', code=None,
                         path=f'evidence/replay-local/case-{i}.json')
            write(self.area / entry['path'], dict(levelId='x', revision=1, seed=12, caseId='solve',
                  result='通过', actual=dict(settlements=1), device='Mock ' + mode))
            rows.append(entry)
        path = case / 'summary.json'
        result = dict(errors=[], cases=rows)
        write(path, result)
        run = lambda: replay(self.area, ['x', 1, 12], {'solve': 1})
        self.assertTrue(run())
        with self.assertRaisesRegex(AssertionError, 'outcome'):
            replay(self.area, ['x', 1, 12], {'solve': 0})
        for bad in [dict(errors=['E_BROWSER']), dict(cases=rows[:1]), dict(cases=[rows[0]] * 2),
                    dict(cases=[rows[0], {**rows[1], 'result': '失败'}])]:
            path.unlink()
            write(path, {**result, **bad})
            with self.assertRaises(AssertionError):
                run()

        path.unlink()
        write(path, result)
        other = self.area / rows[1]['path']
        other.write_bytes((self.area / rows[0]['path']).read_bytes())
        with self.assertRaisesRegex(AssertionError, 'outcome'):
            run()

    def test_installed_bytes_after_use(self):
        (self.area / 'author/projects').mkdir(parents=True)
        (self.area / 'author/projects/new').write_bytes(b'new author work')
        source = self.area / 'author/README.md'
        source.write_bytes(b'original')
        manifest = self.area / 'CONTENTS.sha256'
        manifest.write_bytes((digest(source) + '  author/README.md\n').encode())
        pin = digest(manifest)
        installation(self.area, pin)
        source.write_bytes(b'changed')
        with self.assertRaisesRegex(AssertionError, 'Installation changed'):
            installation(self.area, pin)
        manifest.write_bytes((digest(source) + '  author/README.md\n').encode())
        with self.assertRaisesRegex(AssertionError, 'manifest'):
            installation(self.area, pin)

    def test_export_scope_and_offline_copy(self):
        folder = self.area / 'out'
        isolated = self.area / 'player'
        isolated.mkdir()
        paths = ['game.html', 'start.mjs', 'site/index.html']
        files = []
        for name in paths:
            dest = folder / name
            dest.parent.mkdir(exist_ok=True, parents=True)
            dest.write_bytes(b'local')
            files.append(dict(path=name, sha256=digest(dest), bytes=5))
        write(folder / 'manifest.json', dict(key='local@1', files=files))
        (isolated / 'game.html').write_bytes(b'local')
        check = lambda: export_files(folder, 'local@1', isolated)
        self.assertTrue(check())
        (folder / 'solution.json').write_bytes(b'answer')
        with self.assertRaisesRegex(AssertionError, 'Unlisted'):
            check()
        (folder / 'solution.json').unlink()
        (isolated / 'game.html').write_bytes(b'changed')
        with self.assertRaisesRegex(AssertionError, 'isolated'):
            check()


if __name__ == '__main__':
    unittest.main(verbosity=2)
