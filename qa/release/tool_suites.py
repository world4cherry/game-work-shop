"""Authoring tests shared by two independently gated issuers. No admission policy here."""
from datetime import datetime, timezone
import re
import json
import subprocess
from zipfile import ZipFile
import sys
from evidence import read, digest, hash_bytes, unpack, write, verify_tree, require


def tools(*, app, pair, a, b, meta, pin, out, tag, env, rows, alternate, cover_command, batch_id=None):
    shop = app / 'workshop'
    archive = a / ('AI-Level-Authoring-v' + meta['version'] + '.zip')
    contents = meta['contents']
    python = [sys.executable, '-I', '-B', '-X', 'utf8']
    utc = lambda: datetime.now(timezone.utc).isoformat()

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
        if batch_id is not None:
            record['batch'] = batch_id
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
        with ZipFile(archive) as package:
            catalog = package.read('runtime/catalog/assets.json')
        require(hash_bytes(catalog) == read(shop / 'tools/author-pins.json')['assets.json'], 'Changed model catalog')
        expected = {row['sha256'] for row in json.loads(catalog)['assets']}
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

    def author():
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
        command('cover', [*cover_command, root], cwd=app)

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
        command('alt', alternate(version, other))
        command('alt-read', [*python, 'experiments/verify-author-zip.py', other])
        ref = read(other / 'build.json')
        require(ref['origin']['commit'] == meta['origin']['commit'] and ref['contents'] != contents, 'Bad version control')
        second = out / '异版'
        unpack(other / ('AI-Level-Authoring-v' + version + '.zip'), ref['sha256'], second)
        driver('repair', 'author-repair', origin, record, fresh('repair'), second, out / 'repair', contents)

    def framing():
        driver('framing', 'author-framing', fresh('views'), out / 'views', contents)

    def with_legacy_media(label):
        # Rehearse the exact older gallery handoff. No models travel in v1.
        # Give each clean recipient only the approved optional data it needs.
        root = fresh(label)
        optional = root / 'optional-models'
        optional.mkdir()
        retired = {r['sha256'] for r in read(root / 'runtime/catalog/legacy.json')['assets']}
        gallery = read(app / 'qa/fixtures/levels/gallery/1/art.json')
        for row in gallery['assets']:
            name = row['sha256']
            if name in retired:
                raw = (app / 'production/models' / (name + '.glb')).read_bytes()
                require(hash_bytes(raw) == name, 'Changed gallery asset')
                with (optional / (name + '.glb')).open('xb') as stream:
                    stream.write(raw)
        return root

    def rehearsal():
        path = out / 'rehearsal'
        log = driver('send', 'author-cross', 'rehearse-send', with_legacy_media('static'), path,
                     app / 'qa/fixtures/levels', contents)
        pins = re.findall(r'^labHash galleryHash ([0-9a-f]{64}) ([0-9a-f]{64})\s*$', log.read_text('utf8'), re.M)
        require(len(pins) == 1, 'Missing sender pins')
        driver('receive', 'author-cross', 'rehearse-receive', with_legacy_media('graphics'), path, contents, *pins[0])

    groups = dict(author=author, docs=docs, cover=cover, cli=commands, transfer=transfer, batch=batch,
                  handoff=handoff, repair=repair, framing=framing, rehearsal=rehearsal, screen=screen, desk=desk)
    return groups, command, driver, fresh, extract
