import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { root, requireProduction } from './paths.mjs'

const [task, ...extra] = process.argv.slice(2)
const npmCli = process.env.npm_execpath
if (!npmCli || !process.env.npm_config_user_agent?.startsWith('npm/11.') || !process.version.startsWith('v24.')) {
  throw Error('请在项目根目录使用 Node.js 24 和 npm 11 执行 npm run <命令>')
}
const workshop = join(root, 'workshop')
const art = join(root, 'art-review/catalog')
const tmp = join(root, '.cache/tmp')
mkdirSync(tmp, {recursive: true})
const env = {...process.env, TMP: tmp, TEMP: tmp, TMPDIR: tmp, npm_config_cache: process.env.WORKSHOP_NPM_CACHE || join(root, '.cache/npm')}
function node(dir, ...args) {
  const r = spawnSync(process.execPath, args, { cwd: dir, env, stdio: 'inherit' })
  if (r.error) throw r.error
  if (r.status !== 0) process.exit(r.status ?? 1)
}
const run = (dir, script, ...args) => node(dir, npmCli, 'run', script, ...(args.length ? ['--', ...args] : []))
const worker = (script, ...args) => run(workshop, script, ...args)
const verify = () => node(root, 'scripts/verify-source.mjs')
const build = () => {
  worker('build')
  worker('desk:build')
  worker('ct:build')
}
switch (task) {
  case 'setup':
    verify()
    for (const dir of [workshop, art]) node(dir, npmCli, 'ci', '--no-audit', '--no-fund', ...extra)
    break
  case 'check':
    verify()
    node(root, 'scripts/verify-docs.mjs')
    // These checks need real unpacked projects for execution. Always parse
    // their entry points even when a source check has no package to inspect.
    node(root, '--check', 'qa/author/project-assets.mjs')
    node(root, '--check', 'qa/author/edition.mjs')
    node(workshop, '--check', 'experiments/author-docs.mjs')
    node(root, 'reference-library/checks/library.mjs')
    node(root, '--test', 'reference-library/checks/catalog.test.mjs', 'reference-library/checks/delivery.test.mjs',
      'reference-library/checks/resources.test.mjs')
    node(workshop, '--import', 'tsx', '--test', '../qa/author/project-assets.test.mjs', '../qa/author/library-extension.test.mjs')
    worker('check')
    run(art, 'check')
    node(root, 'production/gallery.mjs')
    break
  case 'build':
    verify()
    build()
    break
  case 'test':
    worker('test', ...extra)
    run(art, 'test')
    break
  case 'test:observe':
    worker('test', '--mode', 'observe', ...extra)
    break
  case 'test:desk':
    worker('desk:test', ...extra)
    break
  case 'test:integration':
    node(workshop, '--import', 'tsx', '--test', '--test-concurrency=1',
      '../qa/content.test.mjs', '../qa/workbench/desk.test.mjs', '../qa/workbench/channels.test.mjs')
    break
  case 'test:browser':
    worker('test:browser')
    worker('desk:browser')
    node(art, '--test', 'viewer.test.mjs')
    break
  case 'test:mechanical':
    if (!extra.length) worker('build')
    node(workshop, '--import', 'tsx', '../qa/dual/mechanical-suite.mjs', ...extra)
    break
  case 'test:play':
    const {suites} = requireProduction()
    node(workshop, '--import', 'tsx', '../qa/play.mjs')
    node(workshop, '--import', 'tsx', 'tools/restart.mjs', ...suites.current)
    break
  case 'test:handoff':
    node(workshop, '--import', 'tsx', '../qa/workbench/handoff.mjs', ...extra)
    break
  case 'workbench':
    worker('desk', ...extra)
    break
  case 'workshop':
    worker('workshop', ...extra)
    break
  case 'preview':
    requireProduction()
    worker('preview', ...extra)
    break
  default: throw Error('未知命令 ' + task)
}
