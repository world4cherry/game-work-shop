"""Internal D03-D11 smoke matrix on a trusted, freshly extracted author ZIP.
Never ship this driver or reference projects with the author distribution.
"""
import json, os, subprocess, sys, time, traceback
from collections import Counter
from hashlib import sha256
from pathlib import Path
if not __debug__ or len(sys.argv)!=2:
 raise SystemExit('python -X utf8 check-author-cli.py <freshly extracted author directory>')
out=Path(sys.argv[1]).resolve()
base,name=out.parent,out.name
source=Path(__file__).resolve().parents[2]
assert (out/'CONTENTS.sha256').is_file() and not (out/'.git').exists()
assert not any((out/d).exists() for d in ['projects','output'])
def read(f):return json.loads(f.read_bytes())
def write(f,d):f.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
log=base/(name+'-cli.json')
assert not log.exists(), 'Use a fresh extraction directory'
events=[]
children={}
parents={}
failures=[]
def call(*args,fail=None,env=None):
 t=time.time()
 r=subprocess.run(['node','tools/level.mjs',*args],cwd=out,text=True,encoding='utf8',capture_output=True,env=env,timeout=400)
 ok=(r.returncode==0 if not fail else r.returncode!=0 and fail in (r.stderr+r.stdout))
 e={'command':list(args),'exit':r.returncode,'pass':ok,'expectedRejection':fail,'sec':round(time.time()-t,2),'stderr':r.stderr[-1200:]}
 try:e['result']=json.loads(r.stdout)
 except:e['stdout']=r.stdout[-900:]
 events.append(e);write(log,events)
 print(len(events),args,ok,r.returncode,round(time.time()-t,1),flush=True)
 assert ok,(r.stdout[-380:],r.stderr[-980:])
 return e.get('result')
# Bind each command to registered QA inputs, never to the most recent
# production content. Prove both the first edit and its actual child.
exports=['lab@1','gallery@1','gallery@2','gallery@3','gallery@4']
children_to_check=['lab@2','gallery@5']
negative={'lab@1':['idle','edge','held'],'lab@2':['idle','edge','held','partial'],
          **{'gallery@'+str(n):['held'] for n in range(1,6)}}
def verify(key):
 report=call('check',key)
 assert report==call('verified',key)
 cases=['author/'+case for case in negative[key]]+['solution/solve']
 expected=[mode+'/'+case for mode in ['mouse','touch'] for case in cases]
 assert report['selfcheck']['cases']==expected
 return report
def run(key):
 id,rev=key.split('@')
 work=out/'projects'/id
 src=source/'qa'/'fixtures'/'levels'/id/rev
 assert src.is_dir() and read(src/'level.json')['revision']==int(rev)
 payload_y=next(o['size'][1]/2 for o in read(src/'level.json')['objects'] if o['id']=='payload') if id=='gallery' else None
 # Each later edition must consume the actual child of the previous
 # successful revise. Never recreate a project or rename revision 1.
 if rev=='1':
  entry=call('create',id,'42')
 else:
  entry=children.pop(key)
  assert entry['from']==id+'@'+str(int(rev)-1)
 dst=out/entry['path']
 assert dst==work/'data'/'levels'/id/rev and dst.is_dir()
 for f in ['level.json','solution.json','acceptance.json','layout.json']:
  if not (src/f).exists():continue
  d=read(src/f)
  if id in ['lab','gallery']:
   for steps in [d.get('steps',[]),*[c['steps'] for c in d.get('cases',[])]]:
    for step in steps:
     if 'x' in step:
      step['world']=[(step.pop('x')-195)*9.5/390,0.6 if id=='lab' else payload_y,0]
      del step['y']
  write(dst/f,d)
 if key=='lab@1':
  call('create',id,fail='已存在')
  call('export',key,fail='E_')
  (work/'budget.json').write_text('{')
  call('draft',key,fail='JSON')
  write(work/'budget.json',{'level':1})
  call('draft',key,fail='E_BUDGET')
  write(work/'budget.json',{})
  path=dst/'acceptance.json';valid=read(path)
  bad=read(path)
  for item in bad['cases']:item['expected']['settlements']=1
  write(path,bad);call('draft',key,fail='E_NEGATIVE')
  write(path,valid)
  call('diagnose',key)
 if (dst/'layout.json').exists():
  # Restore only the old project's own deployed bytes. Preserve the source
  # and the real author compose/check/export path for every revision.
  retired={row['sha256'] for row in read(out/'runtime/catalog/legacy.json')['assets']}
  for row in read(src/'art.json')['assets']:
   digest=row['sha256']
   if digest not in retired:continue
   filename=digest+'.glb'
   path=work/'data/models'/filename
   raw=(source/'production/models'/filename).read_bytes()
   assert sha256(raw).hexdigest()==digest
   if path.exists():assert path.read_bytes()==raw
   else:
    with path.open('xb') as stream:stream.write(raw)
  call('compose',key)
  if id=='gallery' and key in exports:
   path=dst/'layout.json';valid=read(path)
   bad=read(path);bad['title']='changed';write(path,bad)
   call('preview',key,fail='E_STALE')
   write(path,valid)
 call('draft',key)
 call('layout',key)
 call('cover',key)
 report=verify(key)
 if key in children_to_check:
  assert all(path.read_bytes()==saved for path,saved in parents.items()),'parent revision changed'
  return
 if key=='lab@1':
  doc=dst/'level.json'
  saved=doc.read_bytes();doc.write_bytes(saved+b' ')
  call('export',key,fail='E_')
  doc.write_bytes(saved)
  proof=work/report['selfcheck']['path']
  saved=proof.read_bytes();proof.write_bytes(saved+b' ')
  call('export',key,fail='E_STALE')
  proof.write_bytes(saved)
  call('verified',key)
  call('cover',key)
  call('verified',key,fail='E_STALE')
  verify(key)
 game=call('export',key)
 assert Path(game['html']).exists()
 call('export',key,fail='E_EXISTS')
 for f in ['level.json','solution.json','acceptance.json','layout.json']:
  if (dst/f).exists():parents[dst/f]=(dst/f).read_bytes()
 child=call('revise',key)
 assert child['from']==key and child['key']==id+'@'+str(int(rev)+1)
 children[child['key']]=child
 listed=call('list')
 assert [r['revisions'] for r in listed if r['id']==id]==[list(range(1,int(rev)+2))]
 assert all(path.read_bytes()==saved for path,saved in parents.items()),'parent revision changed'
for key in ['doctor',*exports,*children_to_check]:
 try:
  if key=='doctor':
   call('doctor','--static')
   call('doctor',fail='browserType',env={**os.environ,'WORKSHOP_BROWSER_PATH':str(out/'missing-browser.exe')})
   call('doctor')
  else:run(key)
 except Exception:
  failures.append(key)
  traceback.print_exc()
print('TOTAL',len(events),'failed',len([x for x in events if not x['pass']]),flush=True)
print([x['command'] for x in events if not x['pass']])
assert not failures,failures
assert not any(not x['pass'] for x in events)
assert Counter(x['command'][0] for x in events if x['exit']==0)['export']==5

# Original five-export matrix. All four editable gallery layouts must
# independently reject stale previews. The three retired games had none.
edits=[e for e in events if len(e['command'])>1 and e['command'][1] in children_to_check]
assert len(events)-len(edits)==71 and len(edits)==11
rejects=Counter((e['command'][0],e['expectedRejection']) for e in events if e['expectedRejection'])
assert rejects==Counter({('doctor','browserType'):1,('create','已存在'):1,('export','E_'):2,
 ('draft','JSON'):1,('draft','E_BUDGET'):1,('draft','E_NEGATIVE'):1,('export','E_STALE'):1,
 ('verified','E_STALE'):1,('export','E_EXISTS'):5,('preview','E_STALE'):4})
assert [e['command'][1] for e in events if e['command'][0]=='check']==['lab@1',*exports,*children_to_check]
assert sum(len(e['result']['selfcheck']['cases']) for e in events if e['command'][0]=='check')==46
