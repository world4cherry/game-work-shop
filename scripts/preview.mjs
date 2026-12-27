import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { root, sourceLevels, requireProduction } from './paths.mjs'
import { navigation } from '../workshop/tools/publish.ts'
import { preview, browserReady } from '../workshop/tools/serve.mjs'

export async function startPreview(selection, port = 4183) {
  const {suites,scope} = requireProduction()
  const key = selection ?? scope.defaultKey
  if (!suites.current.includes(key)) throw Error('请从当前样例中选择 ' + suites.current.join('、'))
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('无效端口')
  const entries = suites.current.map(item => {
    const [id, rev] = item.split('@')
    return {id, revision: Number(rev)}
  })
  const group = navigation(entries, sourceLevels, key)
  const build = resolve(root, 'workshop/dist')
  readFileSync(resolve(build, 'index.html'))
  const server = preview(build, port, undefined, undefined, group, sourceLevels)
  await browserReady(server, port)
  return server
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [flag, selection, ...extra] = process.argv.slice(2)
  if (flag && (flag !== '--play' || !selection || extra.length)) throw Error('用法 npm run preview -- --play ID@修订')
  const server = await startPreview(selection, Number(process.env.PORT ?? 4183))
  console.log('样例试玩 http://127.0.0.1:' + server.address().port + '/')
}
