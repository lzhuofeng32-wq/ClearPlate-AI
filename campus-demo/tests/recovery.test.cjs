'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {gunzipSync}=require('node:zlib');
const {create,time,epochs:a}=require('../tour/recovery.js');
const scene=require('../tour/scene.json');
const route=create(scene);
function close(actual,expected){
 assert.equal(actual.length,expected.length);
 actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-7,`${actual} != ${expected}`));
}
function model(file){
 const data=gunzipSync(readFileSync(join(__dirname,'..',file)));
 return JSON.parse(data.subarray(4,4+data.readUInt32LE(0)).toString('utf8'));
}

test('Both the home orbit model and the indoor model include the three recovery stations',()=>{
 const indoor=model('tour/hall.gz'),campus=model('assets/campus/exterior.gz');
 assert.equal(indoor.groups.length,scene.keys.length);
 for(const [floor,keys] of Object.entries(scene.stationLayout.fixtureGroups)){
  for(const key of keys){
   const group=indoor.groups[scene.keys.indexOf(key)];
   assert.equal(group.t,floor);
   assert.ok(group.runs.length>0);
  }
  for(const mesh of [campus,indoor]){
   const mats=mesh.groups.filter(g=>g.t===floor).flatMap(g=>g.runs.map(run=>mesh.mat[run[0]]?.[5]));
   for(const name of ['scale','reader','label1','label2','pre']){
    assert.ok(mats.some(m=>m?.endsWith(' · '+name)),floor+'/'+name);
   }
  }
 }
 for(const key of ['pay','return','upperPay','upperReturn']){
  for(const type of ['pano','extra']){
   const bytes=readFileSync(join(__dirname,'../tour',scene[type][key]));
   assert.equal(bytes.readUInt16BE(0),0xffd8);
  }
  assert.ok(scene.locations[key]&&scene.aims[key]);
 }
});

for(const upper of [false,true]){
 const hall=upper?'风味厅':'自选厅';
 const frame=(t,clear)=>route.frame(t,upper,clear);
 const loc=key=>route.point(key,upper);
 test(hall+' — plate stays on a fixed scale until the hands return',()=>{
  for(let i=0;i<=100;i++){
   const t=time('scan',i/100);
   const p=frame(t);
   assert.equal(p.advance,0);
   assert.equal(p.tip,0);
   assert.equal(p.remains,true);
   if(t>=a.placed)close(p.tray,loc('scale'));
   if(p.scanning)assert.equal(p.release,1);
  }
  for(let i=0;i<=100;i++)close(frame(time('redo',i/100)).tray,loc('scale'));
  close(frame(a.grasp).tray,loc('scale'));
  assert.ok(frame(a.lift).height>frame(a.placed).height+.12);
  assert.equal(frame(a.lift).x,loc('scale')[0]);
 });
 test(hall+' — leftovers enter the adjacent chute, only the empty plate moves on the belt',()=>{
  const [cx,cy,cz]=loc('chute');
  for(let i=0;i<=500;i++){
   const p=frame(time('empty',i/500));
   assert.equal(p.x,cx);
   assert.ok(Math.abs(p.tray[1]-cy)<.12);
   assert.ok(p.tray[2]-.145*p.tip>cz);
   assert.ok(p.scanned);
   assert.equal(p.advance,0);
  }
  assert.ok(frame(62.5).angle<-Math.PI/2);
  for(let i=0;i<=500;i++){
   const p=frame(time('belt',i/500));
   assert.equal(p.remains,false);
   if(p.advance>0){
    assert.equal(p.handover,1);
    assert.equal(p.x,loc('belt')[0]);
    assert.equal(p.tray[2],loc('belt')[2]);
   }
  }
  close(frame(a.placedEmpty).tray,loc('belt'));
  assert.equal(frame(a.sent).visible,false);
 });
 test(hall+' — every step can pause and resume, clean plates bypass tipping',()=>{
  for(const clear of [false,true]){
   const steps=clear?['scan','pickup','belt']:['scan','pickup','empty','belt'];
   let previous=null;
   for(const k of steps)for(let i=0;i<=650;i++){
    const t=time(k,i/650,clear),p=frame(t,clear);
    if(previous){
     assert.ok(t>=previous.t-1e-10);
     assert.ok(Math.hypot(...p.tray.map((v,j)=>v-previous.tray[j]))<.042);
    }
    if(clear){assert.equal(p.tip,0);assert.equal(p.remains,false)}
    previous=p;
   }
  }
 });
}
test('Upper collection is at floor height, exactly above its own aisle',()=>{
 for(const k of ['scale','chute','belt','scaleScreen','reader']){
  const low=route.point(k),high=route.point(k,true);
  close(high.map((v,i)=>v-low[i]),scene.stations.flavor.offset);
 }
 close(route.point('intake',true),[-2.77,4.323,5.182]);
});
