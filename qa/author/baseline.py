"""Independent fixture arithmetic. No installed author package needed."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from evidence import FIXTURE, REGISTRY, expectations, read, require
from transfer import SOURCES, OPTIONAL, expected_tasks


def sample():
    keys = [*SOURCES, OPTIONAL[4]]
    return {'sources': {key: (FIXTURE / key).read_text('utf8') for key in keys}, 'manifest': {}}


def coverage():
    level = read(FIXTURE / SOURCES[0])
    obj = level['objects'][1]
    left = obj['position'][0] - obj['size'][0] / 2
    require(obj['id'] == 'blue' and left == -1.25, 'Wrong reference body')
    require(abs(level['scene']['framing']['min'][0] - left - 0.95) < 1e-10, 'Wrong measured excess')
    return [dict(id='blue', source=origin, stage='initial', axes=['x'], bounds=dict(min=[left, 0, -0.4]))
            for origin in ['colliders', '/objects/1']]


def check():
    lock = expectations()
    rows = read(REGISTRY)
    require(len(rows) == len({row['id'] for row in rows}) == 38, 'Catalog identity')
    require(len({row['category'] for row in rows}) == 9, 'Category count')
    controls = [row['id'] for row in rows if row['category'] == 'control']
    require(controls == ['press', 'toggle', 'rotate', 'slide', 'hinge'], 'Unexpected installed controls')
    for rev in (1, 2):
        prefix = f'data/levels/lens-probe/{rev}/'
        scene = read(FIXTURE / prefix / 'level.json')['scene']
        if rev == 1:
            area = scene['framing']
            require(all(abs(b - a - .02) < 1e-10 for a, b in zip(area['min'], area['max'], strict=True)),
                    'Not the tiny frame')
        sources = {prefix + name: (FIXTURE / prefix / name).read_text('utf8')
                   for name in ('solution.json', 'acceptance.json')}
        rows = expected_tasks(sources, prefix)
        require([(r['mode'], r['caseId'], r['steps'], r['observeMs']) for r in rows] ==
                [(mode, key, n, duration) for mode in ('mouse', 'touch')
                 for key, n, duration in (('only-blue', 1, 950), ('solve', 2, 0))], 'Wrong author tasks')
    return {'queries': len(lock['terms']), 'origins': len(coverage()), 'revisions': 2}


if __name__ == '__main__':
    print(check())
