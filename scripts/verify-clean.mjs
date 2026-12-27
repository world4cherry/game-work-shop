// A candidate must be reproducible from its own committed files, including when
// an ignored directory, staged change or an alternate object database is present.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync, readdirSync, readFileSync, realpathSync, existsSync} from 'node:fs'
import {join, resolve, relative, isAbsolute, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const sha = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex')
const writes = [
  '.cache', 'workshop/.cache', 'workshop/evidence', 'workshop/dist', 'workshop/dist-test',
  'workshop/dist-desk', 'workshop/node_modules', 'art-review/catalog/node_modules'
]
const forbidden = /(^|\/)(?:reports|node_modules|\.cache|evidence|dist(?:-test|-portable|-desk)?|__pycache__|test-results|playwright-report|coverage)(?:\/|$)|\.(?:zip|log|tmp|pyc|sqlite3?|db)$/i
const writer = name => writes.some(d => name===d || name.startsWith(d+'/'))
export const root = fileURLToPath(new URL('../', import.meta.url))
export function verifyCheckout(directory = root, {pristine=false, main=true} = {}) {
  const cwd = realpathSync.native(directory)
  // A linked worktree can have the right top level but lose its entire
  // history when the separate checkout owning its metadata is removed.
  const metadata=join(cwd,'.git')
  assert(lstatSync(metadata).isDirectory()&&realpathSync.native(metadata)===metadata,'E_METADATA')
  assert(!existsSync(join(metadata,'commondir')),'E_COMMON_DIR')
  const objects=join(metadata,'objects')
  assert(lstatSync(objects).isDirectory()&&realpathSync.native(objects)===objects,'E_OBJECTS')
  assert(!existsSync(join(objects,'info','alternates')),'E_ALTERNATES')
  assert(!process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES && !process.env.GIT_OBJECT_DIRECTORY,'E_EXTERNAL_OBJECTS')
  assert(!process.env.GIT_DIR && !process.env.GIT_COMMON_DIR && !process.env.GIT_WORK_TREE &&
    !process.env.GIT_INDEX_FILE,'E_GIT_ENV')
  const git = (...args) => execFileSync('git',['--no-optional-locks','-c','core.quotepath=false',...args],
    {cwd,encoding:'utf8',maxBuffer:16*1024*1024}).trimEnd()
  assert.equal(realpathSync.native(git('rev-parse','--show-toplevel')),cwd,'E_REPO')
  assert.equal(realpathSync.native(git('rev-parse','--absolute-git-dir')),metadata,'E_GIT_DIR')
  if (main) assert.equal(git('branch','--show-current'),'main','E_BRANCH')
  const commit = git('rev-parse','HEAD')
  const files = new Map(), dirs = new Set(), extras = new Map()
  for (const row of git('ls-tree','-rz',commit).split('\0').filter(Boolean)) {
    const m = /^(100644|100755) blob ([a-f0-9]{40})\t([^\t\r\n]+)$/.exec(row)
    assert(m,'E_TREE '+row)
    const [, ,oid,name] = m
    assert(!forbidden.test(name)&&!writer(name),'E_OUTPUT '+name)
    files.set(name,oid)
    const parts = name.split('/')
    while (parts.pop() && parts.length) dirs.add(parts.join('/'))
  }
  const entries = []
  function walk(parent) {
    for (const part of readdirSync(join(cwd,parent))) {
      const name=parent?parent+'/'+part:part
      if (name==='.git') continue
      const path=join(cwd,name)
      const info=lstatSync(path)
      // npm on Unix installs command links. Accept only those resolving to
      // ordinary files in this dependency tree, never a linked writer root.
      if (!pristine && info.isSymbolicLink() && /\/node_modules\/\.bin\/[^/]+$/.test(name)) {
        const base=parent.slice(0,-5)
        const target=realpathSync.native(path)
        const rel=relative(join(cwd,base),target)
        assert(writer(base) && !isAbsolute(rel) && rel!=='..' && !rel.startsWith('..'+sep)
          && lstatSync(target).isFile(),'E_NPM_LINK '+name)
        continue
      }
      assert(!info.isSymbolicLink() && (info.isDirectory()||info.isFile()),'E_LINK '+name)
      if (!pristine && writer(name)) {
        if (writes.includes(name)) assert(info.isDirectory(),'E_WRITE_ROOT '+name)
        const base=writes.find(d=>name===d||name.startsWith(d+'/'))
        extras.set(base,(extras.get(base)??0)+Number(info.isFile()))
        if (info.isDirectory()) walk(name)
        continue
      }
      if (info.isDirectory()) {
        assert(dirs.has(name),'E_EXTRA_DIR '+name)
        walk(name)
      } else {
        assert(files.has(name),'E_EXTRA '+name)
        assert.equal(info.nlink,1,'E_SHARED '+name)
        const bytes=readFileSync(path)
        const oid=sha('sha1',Buffer.concat([Buffer.from('blob '+bytes.length+'\0'),bytes]))
        assert.equal(oid,files.get(name),'E_CHANGED '+name)
        entries.push({name,sha:sha('sha256',bytes)})
      }
    }
  }
  walk('')
  assert.equal(entries.length,files.size,'E_MISSING')
  assert.equal(git('status','--porcelain=v1','--untracked-files=all'),'','E_DIRTY')
  assert.equal(git('rev-parse','HEAD'),commit,'E_COMMIT')
  entries.sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)))
  return {commit,tree:git('rev-parse',commit+'^{tree}'),tracked:entries.length,
    content:sha('sha256',JSON.stringify(entries)),writes:Object.fromEntries(extras),entries}
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2)
  assert(!args.length || args.length===1&&args[0]==='--pristine','verify-clean [--pristine]')
  const {entries,...summary}=verifyCheckout(root,{pristine:args.length===1,main:false})
  console.log(JSON.stringify(summary,null,2))
}
