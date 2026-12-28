"""Read-only harness controls. Not a substitute for CLI tests on the integrated ZIP."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit
import baseline
import catalog
import design
import evidence
import geometry
import review
import transfer
from evidence import BASE, FIXTURE, HERE, LOCK, REGISTRY, read, require

# Optional second pass exercises all reference variants using the identified real ZIP.
KIT = Path(sys.argv.pop()).resolve(strict=True) if len(sys.argv) == 2 else None


class Plan:
    """Collect exact invocations without running a command or writing a file."""
    def __init__(self):
        self.registry_path = REGISTRY
        self.registry = read(REGISTRY)
        self.lock = evidence.expectations()
        self.work, self.root, self.out = FIXTURE, BASE, LOCK.parent
        self.calls = {}
        self.api = []
        self.inputs = {}

    def batch(self, requests):
        self.api = requests

    def cli(self, name, args, test=None, **options):
        require(name not in self.calls, 'Duplicate command name')
        self.calls[name] = (args, test, options)

    def remember(self, path, value):
        self.inputs[path] = deepcopy(value)


class OfflineChecks(unittest.TestCase):
    def setUp(self):
        self.plan = Plan()

    def test_private_controls(self):
        lock = self.plan.lock
        self.assertEqual(set(lock['matrix']), {f'AU{i:02}' for i in range(1, 31)})
        self.assertEqual(len({(q['term'], q['category']) for q in lock['terms']}), 77)
        self.assertEqual(sum(q['source'] == 'P2.control' for q in lock['terms']), 10)
        self.assertEqual(sum(q['source'] == 'P3.signals' for q in lock['terms']), 8)
        self.assertEqual(sum(q['source'].startswith('A09.') for q in lock['terms']), 12)
        self.assertEqual(len(lock['sources']), 8)
        self.assertEqual(baseline.check(), {'queries': 77, 'origins': 2, 'revisions': 2})
        extra = evidence.p4_plan()['queries']
        keys = {(q['category'], q['term']) for q in extra}
        self.assertEqual(len(keys), 30)
        self.assertTrue(keys.isdisjoint((q['category'], q['term']) for q in lock['terms']))
        self.assertEqual(sum('reject' in q for q in extra), 4)
        self.assertEqual(sum('gap' in q for q in extra), 5)

    def test_wrong_pins(self):
        for f in [REGISTRY, LOCK, FIXTURE / transfer.SOURCES[0], evidence.P4]:
            original = evidence.digest
            with patch.object(evidence, 'digest', lambda target: '0' * 64 if target == f else original(target)):
                with self.assertRaises(AssertionError):
                    evidence.expectations()
        raw, base_sha = REGISTRY.read_bytes(), self.plan.lock['registry']
        field, = [line for line in raw.splitlines(keepends=True) if b'"requireReturn":' in line]
        base = raw.replace(field, b'')
        self.assertEqual(evidence.hash_bytes(base), base_sha)
        for altered in (base, raw.replace(field, field * 2), raw.replace(field, field.replace(b'false', b'0')),
                        raw.replace(field, field.replace(b'false', b'true')), field + base,
                        raw.replace(b'"version": 1', b'"version": 2', 1), raw + b' '):
            with self.assertRaises(AssertionError):
                evidence.p4_registry(altered, base_sha)
        with self.assertRaises(AssertionError):
            evidence.expectations('p3')

    def test_catalog_plan(self):
        catalog.catalog(self.plan)
        self.assertEqual(sum(k.startswith('q-') for k in self.plan.calls), 77)
        self.assertIn('asset-as-ref', self.plan.calls)
        self.assertEqual(sum(k.startswith('exact-') for k in self.plan.calls), 38)
        self.assertEqual(sum(k.startswith('q-') for k, *_ in self.plan.api), 77)
        for k in ('legacy-all', 'list-all', 'exact-studio', 'exact-snap', 'inspect-snap'):
            self.assertIn(k, self.plan.calls)
        old = deepcopy(self.plan.registry)
        check = self.plan.calls['legacy-all'][1]
        check(old)
        old[1]['license'] = ''
        with self.assertRaises(AssertionError):
            check(old)
        duplicate = [row for row in self.plan.calls.values() if row[0] == ['author', 'search', 'scene', 'natural@1']]
        self.assertEqual(len(duplicate), 1)
        self.assertEqual(len({entry[0] for entry in self.plan.api}), len(self.plan.api))
        calls = [dict(id='fn-' + k, fn=fn, args=args)
                 for k, fn, args, _ in self.plan.api if k.startswith('p4-')]
        cli = [dict(id=k, args=['tools/level.mjs', *args], expectedExit=opts['code'],
                    expect={'exit': opts['code']})
               for k, (args, _, opts) in self.plan.calls.items() if k.startswith('p4-')]
        self.assertEqual(audit.audit_p4(cli, calls), 30)
        for commands, functions in [(cli[1:], calls), (cli, calls[:-1]),
                                    (cli, [*calls[:-1], {**calls[-1], 'args': calls[0]['args']}])]:
            with self.assertRaises(AssertionError):
                audit.audit_p4(commands, functions)

    def test_field_rejections(self):
        error = ('Capability /id E_CAPABILITY: natural@1 scene.framing.profile '
                 'camera perspective studio@1 railway@1 author inspect studio@1')
        catalog.field_error(error, 'natural@1')
        for missing in ('E_CAPABILITY', 'scene.framing.profile', 'perspective', 'camera',
                        'studio@1', 'railway@1', 'author inspect'):
            with self.assertRaises(AssertionError):
                catalog.field_error(error.replace(missing, ''), 'natural@1')

    def test_geometry_rejects_double_count_and_wrong_object(self):
        rows = baseline.coverage()
        review.compare_coverage(0.95, rows, -0.30)
        with self.assertRaises(AssertionError):
            review.compare_coverage(0.95, rows, -0.31)
        for bad in [rows * 2, rows[:1], rows[:1] * 2, [rows[0], {**rows[1], 'id': 'red'}]]:
            with self.assertRaises(AssertionError):
                review.compare_coverage(0.95, bad, -0.30)

    def test_existing_protocol_variants(self):

        with patch.object(design, 'write', self.plan.remember):
            design.contracts(self.plan)
        calls, tests = [], []
        for name, (args, test, options) in self.plan.calls.items():
            if not name.startswith('refs-'):
                continue
            document = self.plan.inputs[self.plan.root / args[-1]]
            calls.append({'fn': 'capabilityReferences', 'args': [document]})
            tests.append((name, test, options))
        if KIT is None:
            self.assertGreater(len(calls), 4)
            return
        proof = subprocess.run(['node', str(HERE / 'functions.mjs')], cwd=KIT,
                               input=json.dumps(calls).encode(), capture_output=True, timeout=30, check=True)
        self.assertFalse(proof.stderr)
        self.assertGreater(len(tests), 15)
        for result, (name, test, options) in zip(json.loads(proof.stdout), tests, strict=True):
            with self.subTest(case=name):
                if options.get('code') == 1:
                    self.assertRegex(result['error'], options['stream'])
                    test(result['error'])
                else:
                    test(result['value'])
        self.assertEqual(sum(k.startswith('assess-field-') for k in self.plan.calls), 4)
        self.assertEqual(len(self.plan.inputs[LOCK.parent / 'decisions.json']), 4)

    def test_motion_fixtures(self):
        tags = ['rail', 'wander', 'carry', 'anchors', 'large-support']
        levels = [geometry.motion(tag)[0] for tag in tags] + [geometry.offset_layout(self.plan)[0]]
        anchored = levels[tags.index('anchors')]
        zone_tag = anchored['winCondition']['children'][-1]['tag']
        self.assertEqual([o['id'] for o in anchored['objects'] if zone_tag in o.get('tags', [])], ['red'])
        calls = [{'fn': 'capabilityReferences', 'args': [level]} for level in levels]
        if KIT is None:
            self.assertGreater(len(calls), 4)
            return
        proof = subprocess.run(['node', str(HERE / 'functions.mjs')], cwd=KIT,
                               input=json.dumps(calls).encode(), capture_output=True, timeout=30, check=True)
        for tag, row in zip(tags + ['offset'], json.loads(proof.stdout), strict=True):
            with self.subTest(tag=tag):
                self.assertNotIn('error', row)

    def test_boundary_arithmetic(self):
        sample = baseline.sample()
        n = transfer.padding_size(sample, transfer.LIMIT)
        # Compute the wire length independently with a three-byte surrogate and exact decimal width.
        for extra in (0, 1):
            names = transfer.SOURCES + [transfer.OPTIONAL[1], transfer.OPTIONAL[4]]
            sources = {name: '{} ' if name == 'budget.json' else sample['sources'][name] for name in names}
            count = 2 + n + extra
            sample['sources'] = sources
            sample['manifest']['files'] = transfer.file_rows(sources)
            sample['manifest']['files'][3]['bytes'] = count
            self.assertEqual(len(transfer.wire(sample)) - 3 + count, transfer.LIMIT + extra)


if __name__ == '__main__':
    unittest.main(verbosity=2)
