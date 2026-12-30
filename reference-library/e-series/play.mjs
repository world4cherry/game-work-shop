/** E 系列试玩装配。仅打包指定原生配置、模型、应用代码与许可。 */
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const here = import.meta.dirname
const workshop = resolve(here, '../../workshop')
const catalog = resolve(here, '../../art-review/catalog')
const local = createRequire(join(workshop, 'package.json'))
const { require: useTS } = local('tsx/cjs/api')
const contract = name => useTS(join(workshop, 'contracts', name + '.ts'), import.meta.url)
const { validate } = contract('validate')
const { validateArt } = contract('art')
const { withPartDigests } = contract('parts')
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const args = parseArgs({ options: {
  port: { type: 'string', default: '4298' }, out: { type: 'string' }, offline: { type: 'string' },
  check: { type: 'boolean' }, only: { type: 'string' }
} }).values

const lessons = { e1: ['e1-lights', 5501], e2: ['e2-garden', 5502], e3: ['e3-air-hockey', 5503] }
if (args.only && !Object.hasOwn(lessons,args.only)) throw Error('请指定 e3、e2 或 e1')
if ([args.check, args.out, args.offline].filter(Boolean).length > 1) throw Error('每次只选择一种输出')
const index = json(join(catalog, 'assets.json')).assets
const files = new Map(), models = new Map(), games = {}
for (const [key, [id, seed]] of Object.entries(lessons)) {
  if (args.only && key !== args.only) continue
  const dir = resolve(here, '..', id, 'example')
  const level = json(join(dir, 'level.json')), layout = json(join(dir, 'layout.json'))
  if (level.id !== id || level.revision !== 1 || level.seed !== seed) throw Error('请核对案例版本及种子 '+id)
  validate('Level', level)
  const rows = [...new Set(layout.placements.map(p => p.asset))].map(id => {
    const a = index.find(m => m.id === id)
    if (!a || !/^[0-9a-f]{64}$/.test(a.sha256)) throw Error('模型未登记 '+id)
    const { sha256, bytes, license, author, source, conversion } = a
    const glb = readFileSync(join(catalog, 'objects', sha256 + '.glb'))
    if (glb.length !== bytes || createHash('sha256').update(glb).digest('hex') !== sha256) throw Error('模型摘要不符 '+id)
    files.set('models/' + sha256 + '.glb', glb)
    models.set(id, { id, author, license, source, conversion })
    return { id, sha256, bytes, license }
  })
  const art = { ...layout, assets: withPartDigests(layout.placements, rows) }
  validateArt(art, level)
  games[key] = { level, art }
}
const licenses = ['three','rapier3d-compat','noble-hashes','ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string']
for (const lib of licenses) files.set('licenses/'+lib+'.txt', readFileSync(join(workshop,'author/licenses',lib+'.txt')))
const data = { games, models: [...models.values()], licenses }
const html = read(join(here, 'index.html'))
files.set('lessons.json', Buffer.from(JSON.stringify(data)))
files.set('index.html', Buffer.from(html))
const { outputFiles } = await local('esbuild').build({
  entryPoints: [join(here, 'app.ts')], outfile: join(here, 'player.js'),
  bundle: true, minify: true, write: false, platform: 'browser', target: 'es2022',
  format: 'iife', nodePaths: [join(workshop,'node_modules')], legalComments:'inline',
  define: { 'import.meta.env.MODE': '"production"', 'import.meta.env.CT_INTERNAL': 'false', '__AUTHOR_KIT__': 'false' }
})
for (const output of outputFiles) files.set('player'+extname(output.path), Buffer.from(output.contents))
console.log('E 系列 · '+Object.keys(games).join(' / ')+' · '+models.size+' 件模型')
if (args.offline) {
  const resources = {}
  for (const [name, raw] of files) {
    if (name.startsWith('models/')) resources[name] = raw.toString('base64')
    if (name.startsWith('licenses/')) resources[name] = raw.toString('utf8')
  }
  const embedded = JSON.stringify({ data, resources }).replaceAll('<', '\\u003c')
  const page = html.replace('<link rel="stylesheet" href="./player.css">', () => '<style>'+files.get('player.css')+'</style>')
    .replace('<script defer src="./player.js"></script>', '')
    .replace('</body>', () => '<script id="bundle" type="application/json">'+embedded+'</script><script>'+
      files.get('player.js').toString().replace(/<\/script/gi, '<\\/script')+'</script></body>')
  writeFileSync(resolve(args.offline), page, { flag:'wx' })
  console.log(resolve(args.offline))
} else if (args.out) {
  const out = resolve(args.out)
  mkdirSync(out)
  for (const [name,raw] of files) {
    const file = join(out,name)
    mkdirSync(dirname(file),{ recursive:true })
    writeFileSync(file,raw,{ flag:'wx' })
  }
  console.log(out)
} else if (!args.check) {
  const port=Number(args.port)
  if (!Number.isInteger(port)||port<1024||port>65535) throw Error('端口应在 1024 到 65535 之间')
  const types={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8',
    '.json':'application/json; charset=utf-8','.glb':'model/gltf-binary','.txt':'text/plain; charset=utf-8'}
  createServer((req,res) => {
    const path=req.url.split('?')[0], key=path==='/'?'index.html':path.slice(1)
    const raw=files.get(key)
    if (!raw || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
    res.writeHead(200,{ 'Content-Type':types[extname(key)], 'Content-Length':raw.length,
      'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
      'Cache-Control':'no-store','Permissions-Policy':'microphone=(), camera=()' })
    res.end(req.method==='HEAD'?undefined:raw)
  }).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'))
}
