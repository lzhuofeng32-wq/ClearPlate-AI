"""Build the read-only public site. Usage: python3 -B tools/build_public.py . www"""
from pathlib import Path
import json
from hashlib import sha256
import sys
import re
import gzip
import shutil
from argparse import ArgumentParser

p=ArgumentParser()
p.add_argument("source",type=Path)
p.add_argument("site",type=Path)
p.add_argument("--revision",help="Optional Git commit for a published build")
args=p.parse_args()
if args.revision and not re.fullmatch(r'[0-9a-f]{40}',args.revision):
    p.error("Please supply a full Git commit ID")
src,out=args.source.resolve(),args.site.resolve()
if not (src/'app/modules.txt').is_file() or not (src/'build.py').is_file():p.error("Source should be the campus-demo directory")
out.mkdir(parents=True,exist_ok=True)
if any(out.iterdir()):p.error("Please specify an empty output directory")
sys.path.insert(0, str(src))
sys.dont_write_bytecode=True
from app.icons import icon, sprite

def read(f):
    return (src/f).read_text(encoding='utf-8')

def put(name,data):
    file=out/name
    file.parent.mkdir(parents=True,exist_ok=True)
    file.write_bytes(data if isinstance(data,bytes) else data.encode('utf-8'))

def copy(f,target=None):
    dest=out/(target or f)
    dest.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(src/f,dest)

def replace(s,old,new):
    if s.count(old)!=1:raise ValueError('unexpected source: '+old)
    return s.replace(old,new)

def span(s,start,end,val):
    b=s.index(start)
    e=s.index(end,b+len(start))
    return s[:b]+val+s[e:]

# Only serve static files from the explicit allow-list. Keep .gz internally
# compressed files as .bin for consistent decoding on different web servers.
for pat in ('assets/campus/*.jpg','assets/trays/*.jpg','assets/models/*.onnx','assets/guide/*.webp','assets/guide/face.png','tour/images/*.jpg','tour/cover.jpg','tour/intro.mp4','vendor/three/*.js'):
    for file in (src).glob(pat):
        copy(file.relative_to(src))
for stem in ['tour/hall','tour/people','assets/campus/exterior']:
    copy(stem+'.gz',stem+'.bin')
put('licenses.txt', '\n\n'.join([read('vendor/three/LICENSE'),'ONNX Runtime Web 1.23.2',read('vendor/onnx/LICENSE'),read('vendor/onnx/ThirdPartyNotices.txt')]))
copy('vendor/onnx/ort-wasm-simd-threaded.mjs','vendor/onnx/factory.js')
put('vendor/onnx/runtime.js',read('vendor/onnx/ort.wasm.min.mjs').split('//# sourceMappingURL=')[0])
put('vendor/onnx/runtime.bin',gzip.compress((src/'vendor/onnx/ort-wasm-simd-threaded.wasm').read_bytes(),compresslevel=7,mtime=0))

# The tour is an independent document. Video streams normally. Mesh, cast,
# full panoramas and gallery images are never part of the home document.
tour=read('tour/index.html')
tour=re.sub(r'<script id="(?:mesh64|cast64|filmSrc)"[^>]*>.*?</script>\s*','',tour)
tour=replace(tour,'data:image/jpeg;base64,@@COVER@@','cover.jpg')
intro=span(read('tour/intro.js'),'window.read64=', 'setSpeed(3);video.muted=',"video.src='intro.mp4';\n")
viewer=read('tour/recovery.js')+'\n'+read('tour/viewer.js')
viewer=replace(viewer,"read64('mesh64')","await packedFile('hall.bin')")
viewer=replace(viewer,"read64('cast64')","await packedFile('people.bin')")
viewer="""async function packedFile(file){const response=await fetch(file);if(!response.ok)throw Error(file);return response.arrayBuffer()}\n"""+viewer
imports={name:'../vendor/three/'+name+'.js' for name in ('three','orbit','room')}
for tag,value in [('@@intro@@',intro),('@@viewer@@',viewer),('@@SCENE@@',read('tour/scene.json').replace('<',r'\u003c')),('@@IMPORTS@@',json.dumps({'imports':imports}))]:
    tour=replace(tour,tag,value)
# Asset URLs change with their bytes, including cached JPEGs, the mesh and intro.
def asset(name):
    return name+'?v='+sha256((out/name).read_bytes()).hexdigest()[:12]
for filename in ('intro.mp4','hall.bin','people.bin'):
    tour=replace(tour,"'"+filename+"'","'"+asset('tour/'+filename)[5:]+"'")
tour=re.sub(r'"(images/[A-Za-z0-9_-]+\.jpg)"',lambda m:'"'+asset("tour/"+m[1])[5:]+'"',tour)
put('tour/index.html',tour)

# In public mode, data remains separated per browser. No privileged route,
# authentication form, token, server-side storage or local service endpoint.
def purchase(s):
    s=span(s,'const post=(name,', 'let current,',"""const localPlans='hl.public.plans.v1';
const post=async(name,body={})=>{
 if(name==='session')return {user:me};
 const saved=JSON.parse(localStorage.getItem(localPlans)||'[]');
 if(name==='state')return {plans:saved};
 if(name==='save'){
   const plan={...body.plan,author:'本机演示',id:(saved[0]?.id||0)+1,createdAt:new Date().toISOString()};
   localStorage.setItem(localPlans,JSON.stringify([plan,...saved].slice(0,20)));
   return {plan}
 }
 throw Error('仅支持浏览器内试算')
};
""")
    s=span(s,'function auth(', 'function refreshNotice()', '')
    s=span(s,' const tabs=', ' <div class="opTabs">',""" const tabs=[['plan','次日采购','basket'],['history','历史清单','clock']];
 D.innerHTML=§<header class="opTop"><h2 id="opHeading">${I('basket')} 采购试算</h2><span class="opUser">仅保存在当前浏览器</span>${closeBtn}</header>
""".replace('§',chr(96)))
    s=replace(s,"tab==='history'?historyPage():tab==='users'?usersPage():accountPage()","historyPage()")
    s=span(s,'function passwordBox(', 'function showValues()', '')
    s=span(s, " if(dest==='users')", " if(dest==='plan'", '')
    s=span(s, 'async function signed(', 'async function run(fn)', '')
    s=span(s,'  if(e.code===401',' }finally{if(id===cycle)',"  msg(e.message||'操作未完成，请重试。')\n")
    s=span(s,'window.showPurchase=','\nD.addEventListener(\'close\'',"""window.showPurchase=async(getContext)=>{
 if(D.open)return;
 current=getContext;cycle++;working=false;forget();me={username:'本机演示',role:'buyer'};
 refreshTimer=setInterval(refreshNotice,3000); D.showModal();await run(()=>route('plan'))
};""")
    s=span(s,"document.addEventListener('visibilitychange'", "D.addEventListener('input'", '')
    s=span(s,"  if(a==='logout')","  if(!me)return;",'')
    s=span(s,'  if(b.dataset.user', "  if(a==='export')",'')
    s=span(s,"   const check=await post('session')","   P.exportPlan(s)",'')
    s=span(s,"  if('repeat' in data)",'\n })\n});\n})();','')
    return s.replace('管理员或采购员保存计划后','在当前浏览器保存计划后')

def scripts():
    parts=[]
    for part in read('app/modules.txt').splitlines():
        data=read('app/'+part)
        if part=='ops/admin.js':data=purchase(data)
        parts.append(data)
    app='\n;\n'.join(parts)
    for marker, name in [('ASSISTANT','assistant'),('SYNC','sync')]:
        app=replace(app,'/* @'+marker+' */',read('app/insights/'+name+'.js'))
    app=span(app,'const isSite=', 'const bookKey=', '')
    app=span(app,'async function localPost(', ' const store=JSON.parse(localStorage.getItem(bookKey)', 'async function ledger(action,change){\n')
    app=replace(app,'window.showPurchase(context,localPost)','window.showPurchase(context)')
    app=replace(app,'crypto.randomUUID()',"(crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join(''))")
    app=app.replace('打开右上角的采购后台，登录后可按日均销量','打开右上角的采购试算，可按日均销量')
    app=replace(app,'__POSES__',json.dumps({f.stem:'assets/guide/'+f.name for f in sorted((src/'assets/guide').glob('*.webp'))}))
    app=span(app,'function engine(){\n return imports','function setState(value)',"function engine(){return imports??=import('./vendor/three/three.js')}\n")
    app=span(app,"  if(!roamURL){","  const frame=roamFrame", "  roamURL='tour/index.html';\n")
    app=replace(app,''' "data:image/jpeg;base64,"+el('campusSky').textContent.trim()'''.strip(),"'assets/campus/sky.jpg'")
    app=span(app,' const inflate=id=>',' async function load(){','')
    app=span(app,'   const [code,data]=await Promise.all([inflate(', ' function prepare(){',"""   const [T,data]=await Promise.all([import('./vendor/three/three.js'),unpackBinary('assets/campus/exterior.bin')]);
   renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,alpha:false});
   scene=await makeExterior(T,renderer,data);
   if(page==='home')scene.render(state,view,false);
   if(changed)draw(false);
 }
""")
    app=replace(app,"if(!el('campusModel')?.firstChild)return;","if(!changed)return;")
    app=span(app,'function bytes(id){','let page=',"""async function unpackBinary(url){
 const resp=await fetch(url);
 if(!resp.ok)throw Error(url);
 return new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
let ortLoading;
window.loadORT=()=>ortLoading??=Promise.all([import('./vendor/onnx/runtime.js'),unpackBinary('vendor/onnx/runtime.bin')]).then(([api,binary])=>{
 api.env.wasm.wasmPaths={mjs:new URL('vendor/onnx/factory.js',document.baseURI).href,wasm:URL.createObjectURL(new Blob([binary],{type:'application/wasm'}))};
 api.env.wasm.numThreads=1;
 api.env.wasm.proxy=false;
 return api
}).catch(e=>{ortLoading=null;throw e});
""")
    for idx,name in [(1,'unet'),(2,'yolo')]:
        app=replace(app,f"bytes('net{idx}')",f"'assets/models/{name}.onnx'")
    # Illustration on the landing card from a verified run over the bundled
    # sample1.jpg, replaced by live inference when the user opens the tray.
    app=replace(app,"navigate();example(0);","""displayDemo([
 {x:.09389,y:.52176,w:.35235,h:.42124,label:'米饭'},
 {x:.14905,y:.08915,w:.25512,h:.37366,label:'蔬菜'},
 {x:.59189,y:.14626,w:.24784,h:.28726,label:'肉类'},
 {x:.53187,y:.53314,w:.26601,h:.35749,label:'鸡蛋'}
]);
navigate();""")
    app=replace(app,"views.forEach((o,j)=>setPress(o,view===j));","""const picture=$$('#scenes picture')[view];
 const img=picture.querySelector('img'),source=picture.querySelector('source');
 if(img.dataset.full){
    source.srcset=source.dataset.portrait;img.src=img.dataset.full;delete img.dataset.full
 }
 views.forEach((o,j)=>setPress(o,view===j));""")
    app=replace(app,"if(page==='tray')requestAnimationFrame(paint)", "if(page==='tray'){if(!run)example(0);requestAnimationFrame(paint)}")
    return app

app=scripts()
assert not any(w in app for w in ('/ops/', '/plates/', 'opAuthForm','localPost('))
app=replace(app,"roamURL='tour/index.html'","roamURL='"+asset('tour/index.html')+"'")
app=replace(app,"'assets/campus/exterior.bin'","'"+asset('assets/campus/exterior.bin')+"'")
put('app.js',app)
put('site.css',read('app/styles.css')+'\n'+read('app/small.css')+'\n#scenes{background:url("assets/campus/k-224.jpg") center/cover no-repeat}')
shell=read('app/shell.html')
shell=replace(shell,'@lock<span>采购后台','@basket<span>采购试算').replace('采购后台','采购试算').replace('次日采购与权限管理','次日采购试算 · 数据仅存当前浏览器')
shell=re.sub('@([a-z]+)',icon,shell)
shell=span(shell,'__RUNTIME__','</body>', '<script src="app.js"></script>\n')
shell=replace(shell,'<style>__STYLE__</style>','<link href="site.css" rel="stylesheet"><link rel="license" href="licenses.txt">')
shell=replace(shell,'data:image/png;base64,__FACE__','assets/guide/face.png')
shell=replace(shell,'__ICONS__',sprite)
hero=[]
thumbs=[]
for i,(key,label) in enumerate(zip('kif',['食堂鸟瞰','校园全景','教学楼视角'])):
    full=f'assets/campus/{key}-2880.jpg'
    portrait=f'assets/campus/{"pqr"[i]}-1900.jpg'
    source=f'data-portrait="{portrait}"' if i else f'srcset="{portrait}"'
    img=f'src="assets/campus/{key}-224.jpg" data-full="{full}"' if i else f'class="active" fetchpriority="high" src="{full}"'
    hero.append(f'<picture><source media="(max-aspect-ratio:11/10)" {source}><img {img} alt="{label}"></picture>')
    thumbs.append(f'<button class="shot" aria-pressed="{str(i==0).lower()}" aria-label="{label}" title="{label}"><img src="assets/campus/{key}-224.jpg" alt=""></button>')
shell=replace(shell,'__HERO__',''.join(hero))
shell=replace(shell,'__THUMBS__',''.join(thumbs))
for i in range(1,4):
    shell=replace(shell,f'__SAMPLE{i}__',f'assets/trays/sample{i}.jpg')
shell=shell.replace('alt="" src="assets/trays/', 'loading="lazy" alt="" src="assets/trays/')
assert '__' not in shell and '@@' not in tour
for name in ('site.css','app.js'):
    shell=replace(shell,'"'+name+'"','"'+asset(name)+'"')
version=read('VERSION').strip()
if not re.fullmatch(r'campus-v\d+\.\d+\.\d+(?:-rc\.\d+)?',version):
    p.error('Invalid campus release identifier')
marker='<meta name="clearplate-release" content="'+version+'">'
if marker not in shell or marker not in tour:
    p.error("The home page, tour and VERSION must agree")
put('index.html',shell)
# This file is also useful when the server and GitHub are updated separately.
entrypoints=('index.html','app.js','site.css','assets/campus/exterior.bin',
             'tour/index.html','tour/hall.bin','tour/intro.mp4','tour/people.bin')
release={'version':version,'revision':args.revision,'module':'campus-demo',
         'sha256':{key:sha256((out/key).read_bytes()).hexdigest() for key in entrypoints}}
put('release.json',json.dumps(release,sort_keys=True,indent=2)+'\n')
print('STATIC OK',len(list(out.rglob('*'))),'entries; document',len(shell.encode()),'bytes')
