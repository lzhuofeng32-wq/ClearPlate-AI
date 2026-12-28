import bpy as b,bmesh,json,sys,math,random,os,time
from mathutils import Vector as V,Matrix as M
from math import pi,sin,cos
from pathlib import Path
args=sys.argv[sys.argv.index('--')+1:]
if not b.app.background:
 raise RuntimeError('Run in background mode only.')
root=Path(__file__).resolve().parent
style,view,width,samples=args[:4]; W=int(width); S=int(samples)
idx='ABC'.index(style)
def pick(*v):return v[idx]
random.seed(39)
b.ops.wm.read_factory_settings(use_empty=True)
sc=b.context.scene; sc.render.engine='CYCLES';sc.cycles.samples=S;sc.cycles.max_bounces=4;sc.cycles.use_denoising='no-denoise' not in args
sc.cycles.diffuse_bounces=2;sc.cycles.sample_clamp_indirect=3
sc.render.resolution_percentage=100;sc.render.resolution_x=W;sc.render.resolution_y=round(W*(.88 if view=='map' else .625))
sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
try:sc.view_settings.look='AgX - Medium High Contrast'
except:pass
G,L,forms,C=json.loads((root/'geom.json').read_text(encoding='utf8'))
C.update(dict(zip(['Jade','Olive velvet','Oak','Walnut','Charcoal','Travertine','Limestone','Ivory','Glaze','Champagne','Trim','Display','Mint','Floor','Shirt','Blush','Hair','Skin','Jeans','Apron','Backdrop','Coral','Yellow','Blue','Black','Stone','Glow','White','Tile','Sage'],pick(
'236457 748c54 d29861 855138 283d3b e9ded0 f4e6cf fff3db 386949 ddb46c 184239 143e35 c8ed84 bdbba3 e9b75b e78a71 422b26 f9bc88 486475 29624f c7dbcc ed8750 f9c758 5599a0 242533 cab98e ffe6ac fffff2 ded4bb 679878',
'15857c f69564 f3c78a b7784f 29535a fce8c8 fff3d3 fff8ec ff845c f8bb54 26827a 15575c ffe88a f5d9b2 f7bf37 ff8473 513442 ffd0a2 518ec6 249f91 fbe0ae f77b6a fcc746 6ccad5 302539 ffdf86 ffd99d fffcf4 eed6ba 7ed5ac',
'394c89 7acac6 c57e55 854555 323255 d4d1e9 f2e3cf ffeaca 3ac3bf ef8175 293152 14294c 64edfc 888eb6 ffb55b ff836b 432c51 fbc492 4f62a5 404479 616685 f07a78 f8bb59 56cfdd 221a38 bba4b3 ffac59 fff3da ababd1 68b9af').split())))
if idx==2:C.update({'Scan':'55ffef','2700K':'ff9264','Opaline':'ffd086'})
def rgb(code):
 return tuple(((int(code[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))
mats={}
for k,v in C.items():
 m=b.data.materials.new(k);m.use_nodes=True;mats[k]=m;p=m.node_tree.nodes.get('Principled BSDF');ip=p.inputs
 col=(*rgb(v),1);m.diffuse_color=col;ip['Base Color'].default_value=col;ip['Roughness'].default_value=pick(.42,.71,.29)
 if k in ['Steel','Copper','Champagne']:ip['Metallic'].default_value=pick(.68,.17,.52)
 if k=='Clear':ip['Alpha'].default_value=.105
 if k in ['Glow','Sky','2700K','Text','Opaline','Mint','Scan','Amber pixels']:
  ip['Emission Color' if 'Emission Color'in ip else 'Emission'].default_value=col
  ip['Emission Strength'].default_value= (1.2 if k=='Text' else pick(2.5,1.65,4))
 if k in ['Oak','Walnut','Travertine','Olive velvet'] and idx!=1:
  n=m.node_tree.nodes;links=m.node_tree.links;noise=n.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=7 if k in ['Oak','Walnut'] else 64
  tx=n.new('ShaderNodeTexCoord');mul=n.new('ShaderNodeVectorMath');mul.operation='MULTIPLY';mul.inputs[1].default_value=(.55,8,8) if k in ['Oak','Walnut'] else (1,1,1)
  links.new(tx.outputs['Object'],mul.inputs[0]);links.new(mul.outputs[0],noise.inputs[0])
  ramp=n.new('ShaderNodeValToRGB')
  for e,f in zip(ramp.color_ramp.elements,[.53,1.32]):e.color=tuple(x*f for x in col[:3])+(1,)
  links.new(noise.outputs[0],ramp.inputs[0]);links.new(ramp.outputs[0],ip['Base Color'])
collections={}
def put(o,group):
 if group not in collections:
  c=b.data.collections.new(group);sc.collection.children.link(c);collections[group]=c
 collections[group].objects.link(o);return o
def shape(typ,**kw):
 bm=bmesh.new();typ(bm,**kw);bm.verts.index_update()
 out=([tuple(v.co) for v in bm.verts],[[v.index for v in f.verts] for f in bm.faces]);bm.free();return out
forms['box']=shape(bmesh.ops.create_cube,size=1)
forms['sphere']=shape(bmesh.ops.create_uvsphere,u_segments=12,v_segments=8,radius=.5)
forms['tiny']=shape(bmesh.ops.create_icosphere,subdivisions=2,radius=.5)
forms['tube']=shape(bmesh.ops.create_cone,cap_ends=True,cap_tris=False,segments=20,radius1=.5,radius2=.5,depth=1)
forms['ball']=shape(bmesh.ops.create_uvsphere,u_segments=24,v_segments=14,radius=.5)
forms={k:([V(pt) for pt in pts],f) for k,(pts,f) in forms.items()}
batches={}
def insert(gr,k,t,A):
 pts,faces=forms[t];vv,ff=batches.setdefault((gr,k,t),([],[]));offset=len(vv)
 vv.extend(A@v for v in pts);ff.extend(tuple(offset+j for j in f) for f in faces)
def part(gr,k,t,pos,scale,rot=None):
 insert(gr,k,t,M.Translation(V(pos))@(rot if rot is not None else M.Identity(4))@M.Diagonal((*scale,1)))
def area(x,y):
 return (('01 Storage' if x>3.55 else '02 Kitchen') if y>2.3 else '03 Service' if y>-1.3 else '04 Dining' if x<2.63 else ('05 Return' if x<4.86 else '06 Recognition') if y>-6.9 else ('08 Operations' if x<4.86 else '07 Waste'))
for name,instances in G.items():
 k,t=name.split(':')[-1].split('|')
 for a in instances:
  x,y,z=a[3::4];group=area(x,y)
  if name.startswith('roof:'):group='Ceiling'
  elif name.startswith('base:'):group='Foundation'
  elif name.startswith('hood:'):group='Service canopy'
  elif max(abs(a[i]) for i in [0,5,10])>13:group='Architecture'
  insert(group,k,'tiny' if t=='sphere' and k.startswith('Produce') else t,M((a[:4],a[4:8],a[8:],(0,0,0,1))))
# seven posed characters, in the same service and dining zones
exec(compile((root/'cast.py').read_bytes(),str(root/'cast.py'),'exec'))
for (group,k,t),(verts,faces) in batches.items():
 mesh=b.data.meshes.new(k);mesh.from_pydata(verts,[],faces);mesh.update();mesh.materials.append(mats[k])
 ob=put(b.data.objects.new(k+' '+t,mesh),group)
 if t not in ('box','tube'):
  mesh.polygons.foreach_set('use_smooth',[True]*len(mesh.polygons))
 if t=='box' and not k.startswith('Produce'):
  mod=ob.modifiers.new('Edge radius','BEVEL');mod.width=pick(.012,.039,.021);mod.segments=3;mod.harden_normals=True
del batches
fontpath=next((f for f in ['/System/Library/Fonts/STHeiti Medium.ttc','/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc','/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc','/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf'] if os.path.isfile(f)),None)
font=b.data.fonts.load(fontpath) if fontpath else b.data.fonts[0]
for txt,x,y,z,w,h,k,r in L:
 fontdata=b.data.curves.new(txt,'FONT');fontdata.body=txt;fontdata.font=font;fontdata.align_x='CENTER';fontdata.align_y='CENTER';fontdata.extrude=.003
 o=put(b.data.objects.new(txt,fontdata),'Ceiling' if z>2.63 else area(x,y))
 o.location=(x,y+(.007 if r else -.007),z);o.rotation_euler=(pi/2,0,r);o.data.materials.append(mats[k])
b.context.view_layer.update()
for o in sc.objects:
 if o.type=='FONT':
  row=next(q for q in L if q[0]==o.data.body)
  bd=o.bound_box;o.scale=(row[4]/max(.01,bd[4][0]-bd[0][0]),row[5]/max(.01,bd[2][1]-bd[0][1]),1)
sc.world=b.data.worlds.new('Studio');sc.world.use_nodes=True;bg=sc.world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(*rgb(pick('ffefd7','fff3db','9299f5')),1);bg.inputs[1].default_value=pick(.84,1.01,.42)
def lamp(pos,color,watts,size,aim=None,kind='AREA'):
 light=b.data.lights.new('Studio',kind);light.energy=watts;light.color=rgb(color)
 if kind=='AREA':light.shape='DISK';light.size=size
 elif kind=='SUN':light.angle=size
 else:light.shadow_soft_size=size
 o=put(b.data.objects.new('Studio',light),'Lighting');o.location=pos
 if aim:o.rotation_euler=(V(aim)-V(pos)).to_track_quat('-Z','Y').to_euler()
lamp((-10,-7,10),pick('ffe2a9','fff1d3','ffb188'),pick(4.4,2.3,.45),pick(.09,.23,.12),(0,0,0),'SUN')
lamp((-8,-5,4),pick('fff9ea','fff2dc','87adff'),pick(1450,2000,950),7,(0,-4,1))
for x in [-5,-.5,5]:
 for y in [-8,-3,2]:lamp((x,y,3.69),pick('fff2d8','fff3de','ff9e7a'),pick(128,165,55),3)
for x in [-5,-1,3,6]:lamp((x,-1.66,3.15),pick('fff4df','fff6ec','93f4ff'),pick(58,75,78),2,(x,0,.92))
for x,y in [(-5.7,-3.58),(-2.69,-3.58),(-5.7,-6.43),(-2.69,-6.43),(.35,-6.43),(-5.7,-9.23),(-2.69,-9.23),(.35,-9.23)]:lamp((x,y,2.97),'ffd095',18,.25,None,'POINT')
cam=b.data.cameras.new('Camera');sc.camera=put(b.data.objects.new('Camera',cam),'Camera')
def look(pos,target,lens):
 sc.camera.location=pos;sc.camera.rotation_euler=(V(target)-V(pos)).to_track_quat('-Z','Y').to_euler();cam.lens=lens
look((1.35,-9.82,2.44),(-1.88,-.34,1.56),31)
if view=='map':
 collections['Garden'].hide_render=True;collections['Ceiling'].hide_render=True;cam.type='ORTHO';cam.ortho_scale=27.7;look((-9,-27,29),(0,-2.24,.66),31)
else:collections['Foundation'].hide_render=True
dest=Path(sys.argv[-1]).absolute()
dest.mkdir(parents=True,exist_ok=True)
if 'save' in args:
 for ob in list(sc.objects):
  if ob.type=='FONT':
   m=b.data.meshes.new_from_object(ob.evaluated_get(b.context.evaluated_depsgraph_get()))
   u=put(b.data.objects.new(ob.name+' sign',m),ob.users_collection[0].name);u.matrix_world=ob.matrix_world.copy();b.data.objects.remove(ob,do_unlink=True)
 b.ops.wm.save_as_mainfile(filepath=str(dest/(style+'.blend')),compress=True)
if 'only-save' in args: sys.exit(0)
sc.render.filepath=str(dest/(style+'-'+view+'.png'))
b.ops.render.render(write_still=True)
