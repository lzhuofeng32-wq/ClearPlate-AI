def person(n,x,y,angle,shirt):
 chef=n<3;group='People / '+str(n+1);rot=M.Rotation(angle,4,'Z')
 scale=([1,1.02,.98,1.01,.94,1,.94][n])
 base=M.Translation((x,y,.215 if chef else 0))@rot@M.Scale(scale,4)
 def body(c,p,s,t='ball',angle=0,axis='Y'):
  insert(group,c,t,base@M.Translation(p)@M.Rotation(angle,4,axis)@M.Diagonal((*s,1)))
 def seg(c,a,d,w):
  u,v=V(a),V(d);e=v-u
  insert(group,c,'ball',base@M.Translation((u+v)/2)@e.to_track_quat('Z','Y').to_matrix().to_4x4()@M.Diagonal((w,w,e.length+w*.7,1)))
 shirt='White' if chef else shirt
 for h in (-1,1):
  stride=(.12*h if not chef else 0)
  seg('Jeans',(h*.102,0,.79),(h*.135,stride,.14),.171)
  body('White',(h*.134,stride-.04,.105),(.189,.307,.185))
  body('Black',(h*.134,stride-.04,.047),(.189,.31,.062),'soft')
 body('Jeans',(0,0,.77),(.396,.288,.254))
 body(shirt,(0,0,1.054),(.513,.392,.695))
 body(shirt,(0,0,.905),(.443,.33,.257),'soft')
 body('Skin',(0,0,1.385),(.175,.17,.24))
 if chef:
  body('Apron',(0,-.155,1.04),(.368,.094,.426),'soft')
  body('Apron',(0,-.16,.815),(.46,.097,.35),'soft')
  body('Yellow',(0,-.209,1.124),(.064,.016,.066))
  for h in [-1,1]:seg('Apron',(h*.112,-.177,1.133),(h*.16,-.046,1.327),.042)
 else:
  body('White',(0,-.192,1.18),(.096,.017,.087))
  if n in [3,5]:
   body('Apron',(0,.189,1.063),(.419,.243,.543),'soft')
   body('Sage',(0,.315,1.016),(.34,.062,.217),'soft')
   for h in [-1,1]:seg('Apron',(h*.154,-.115,1.32),(h*.16,-.154,1.013),.059)
 for h in (-1,1):
  start=(h*.21,0,1.234);bend=(h*.312,-.069,.977);end=(h*.249,-.398,1.009)
  if chef:end=(h*.233,-.394,1.32 if h==1 else 1.17);bend=(h*.306,-.11,1.06)
  seg(shirt,start,bend,.176);seg('Skin',bend,end,.118);body('Skin',end,(.129,.149,.132))
 if not chef:
  body('Walnut',(0,-.406,1.057),(.594,.387,.038),'soft')
  body('Stone',(0,-.407,1.08),(.553,.353,.016),'soft')
  for h in [-1,1]:
   body('White',(.136*h,-.405,1.114),(.236,.236,.109),'bowl')
   for j in range(9):
    body(random.choice(['Produce.002','Produce.001','Produce'] if h<0 else ['White'] ),(.136*h+.062*sin(j*2.4),-.405+.06*cos(j*2.4),1.155+random.random()*.023),(.076,.076,.069))
 else:
  seg('Steel',(.235,-.37,1.376),(.168,-.63,1.10),.025)
  body('Steel',(.166,-.63,1.10),(.117,.13,.047))
 size=pick(.475,.576,.51)
 face=base@M.Translation((0,0,1.374+size*.443))@M.Rotation([.28,-.14,.04,-.36,.5,-.33,.4][n],4,'Z')@M.Scale(size,4)
 def f(c,p,s,a=0):insert(group,c,'ball',face@M.Translation(p)@M.Rotation(a,4,'Y')@M.Diagonal((*s,1)))
 f('Skin',(0,0,0),(1,.908,1.02))
 f('Hair',(0,.083,.121),(1.057,.917,.982))
 f('Hair',(0,-.179,.348),(1.02,.62,.45))
 for h in [-1,1]:
  f('Skin',(h*.474,0,-.058),(.167,.152,.235))
  f('Hair',(h*.445,-.155,.131),(.136,.211,.44),h*-.15)
  f('Black',(h*.197,-.417,-.043),(.072,.055,.126))
  f('White',(h*.197-.01,-.446,-.011),(.022,.012,.031))
  f('Hair',(h*.203,-.408,.105),(.14,.044,.033),h*.087)
  f('Blush',(h*.284,-.354,-.151),(.131,.036,.061))
  f('Hair',(h*.233,-.362,.292),(.398,.206,.207),-.33)
 f('Skin',(0,-.449,-.116),(.073,.077,.071))
 f('Hair',(0,-.41,-.21),(.125,.041,.052));f('Skin',(0,-.425,-.188),(.136,.044,.045))
 if chef:
  f('White',(0,.008,.492),(1.11,.972,.492))
  for i in [-1,0,1]:f('White',(i*.32,0,.62),(.59,.86,.48+.11*(i==0)))
  f('Apron',(0,-.472,.421),(.116,.041,.12))
 if n in [4,6]:
  f('Hair',(0,.32,.456),(.579,.579,.568));f('Coral',(0,.28,.332),(.61,.58,.204))
for j,pose in enumerate([(-4.19,.81,.02,''),(-1.54,.81,.04,''),(1.21,.81,.02,''),(-4.86,-1.66,2.64,'Blue'),(-2.77,-1.86,1.04,'Yellow'),(.44,-2.06,-.68,'Coral'),(3.8,-6.29,2.82,'Sage')]):person(j,*pose)
for j in range(18):
 x=random.uniform(-15,-10);y=random.uniform(-14,13);z=random.uniform(.75,2.6)
 part('Garden','Walnut','tube',(x,y,z*.45),(.18,.18,z))
 for i in range(13):
  part('Garden',random.choice(['Leaf.001','Leaf.002','Sage']),'tiny',(x+random.uniform(-1,1),y+random.uniform(-1,1),z+random.uniform(-.9,.7)),(1.16,1.22,.87))
part('Garden','Olive velvet','box',(-17,-2,-.5),(17,32,.4))
if view=='map':
 part('Ground','Backdrop','box',(0,0,-.63),(180,180,.22))
else:
 part('Garden','Sky','box',(-19,0,3),(.1,64,19))
# contrast stitch band on the counter lip and pendants
for i in [-5.7,-2.69,.35]:
 for y in [-3.58,-6.43,-9.23]:
  if y==-3.58 and i==.35:continue
  part('Ceiling','Champagne','tube',(i,y,3.116),(.479,.479,.016))
if idx==1:
 for j in range(20):
  x=-6.12+.455*j
  z=2.515+.167*((j%5-2)/2)**2
  forms['pennant']=([V(p) for p in [(-.5,0,0),(.5,0,0),(0,0,-1)]],[(0,1,2)])
  part('Ceiling',['Yellow','Coral','White','Blue','Jade'][j%5],'pennant',(x,.83,z),(.36,1,.285))
  part('Ceiling','Walnut','tube',(x,.83,(z+2.8)/2),(.013,.013,2.8-z))
if idx==2:
 for z in (.13,.81):
  part('03 Service','Scan','box',(-1.98,-.745,z),(8.67,.014,.019))
 for x in [-7.55,-5.03,-2.53,-.035,2.43,4.98,7.55]:
  part('Ceiling','Scan','box',(x,-4,3.75),(.044,11,.019))
for j in range(280):
 x=random.uniform(-13,-9.6);y=random.uniform(-15,9);z=1.1+1.23*sin(y*.73)+random.uniform(-.6,.32)
 part('Garden',random.choice(['Leaf.001','Leaf.002','Sage']),'tiny',(x,y,z),(.65,.65,.57))
