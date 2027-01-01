const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../app/core.js');
const A={origin:'manual',round:'R-001',tray:'HL-02',phase:'before',at:10000000,photo:'photo.A',g:480};
const B={...A,phase:'after',at:A.at+12*60*1000,photo:'photo.B',g:86};

test('Both presentation outcomes follow the declared portions',()=>{
 assert.equal(M.total('before'),480);
 assert.equal(M.total('after'),86);
 assert.equal(M.total('after',true),0);
 assert.deepEqual(M.assess(A,B),{eaten:394,remaining:86,served:480,ratio:394/480,clear:false});
 assert.deepEqual(M.assess(A,{...B,g:0}),{eaten:480,remaining:0,served:480,ratio:1,clear:true});
 assert.equal(M.assess(A,{...B,g:480}).ratio,0);
});
test('Net weights are calculated in hundredths of a gram; missing is distinct from zero',()=>{
 assert.equal(M.grams('780.21','300.21'),480);
 assert.equal(M.grams('86.19','86.19'),0);
 assert.equal(M.grams(''),null);
 assert.equal(M.grams(null),null);
 assert.equal(M.assess({...A,g:123.48},{...B,g:12.45}).eaten,111.03);
 assert.throws(()=>M.grams(10,10.01),/毛重/);
 for(const invalid of [-1,10001,NaN,Infinity,'1e2','0.001','-0','<12>',' ']){
  assert.throws(()=>M.grams(invalid));
 }
});
test('Plate, serving ID, source, direction, time, evidence and net mass must all agree',()=>{
 for(const change of [{phase:'before'},{tray:'HL-03'},{origin:'sample'},{round:'R-002'},{at:A.at},{at:A.at-1},{at:A.at+M.maxAge+1},{photo:A.photo},{photo:''},{g:481},{g:-.5}]){
  const out=M.assess(A,{...B,...change});
  assert.ok(out.error,String(Object.keys(change)));assert.ok(!('eaten' in out));
 }
 assert.ok(M.assess(A,{...B,at:A.at+M.maxAge}).eaten);
 assert.throws(()=>M.shot({...A,g:0}));
 assert.throws(()=>M.shot({...B,round:''}));
 assert.throws(()=>M.shot({...A,at:Infinity}));
 assert.throws(()=>M.shot({...A,origin:'browser'}));
 assert.throws(()=>M.shot({...A,tray:'<XX>'}));
});
test('Photo-only and incomplete records never generate a mass estimate',()=>{
 for(const x of [M.assess({...A,g:null},B),M.assess(A,{...B,g:null})]){
  assert.ok(x.imagesOnly);
  assert.equal(x.eaten,undefined);
 }
 assert.match(M.assess(undefined,B).error,/缺少/);
 assert.match(M.assess(A).error,/等待/);
});
test('Visitor order is irrelevant. Simultaneous scans use arrival order for display only',()=>{
 const desk=M.roundBook();
 const first=desk.add(A);
 const other=desk.add({...A,tray:'HL-03'});
 const returned=desk.add({...B,tray:'HL-03'});
 const returned2=desk.add(B);
 assert.equal(M.result(returned2).eaten,394);
 assert.equal(desk.get(first.key).before.tray,returned2.after.tray);
 assert.equal(desk.get(other.key),returned);
 assert.equal(desk.last(),returned2);
 assert.equal(desk.rows()[0],returned2);
 assert.equal(desk.add({...B,tray:'HL-03'}),returned);
 assert.equal(desk.last(),returned2);
});
test('Late transmission of a before scan joins the right record and repeated packets are idempotent',()=>{
 const desk=M.roundBook();
 const open=desk.add(B);
 assert.equal(open.before,undefined);
 const complete=desk.add(A);
 assert.equal(complete.after.g,86);
 assert.equal(desk.add(A),complete);
 assert.equal(desk.add(B),complete);
 assert.equal(desk.rows().length,1);
 assert.throws(()=>desk.add({...B,g:75}),/已有/);
 assert.equal(M.result(desk.get(open.key)).remaining,86);
});
test('Reject incompatible captures without discarding the valid first photo',()=>{
 const desk=M.roundBook();
 const item=desk.add(A);
 assert.throws(()=>desk.add({...B,g:500}));
 assert.equal(desk.get(item.key),item);
 assert.equal(desk.active(' ｈｌ-０２ ',A.origin,A.at+10),item);
 assert.equal(desk.active(A.tray,A.origin,A.at+M.maxAge+1),undefined);
 assert.equal(desk.add(B).after.g,86);
 assert.equal(desk.active(A.tray,A.origin,B.at+1),undefined);
});
test('Reusing the same physical tray, or using a separate data source, cannot overwrite a previous meal',()=>{
 const desk=M.roundBook();
 const x=desk.add(A),next=desk.add({...A,round:'R-002'}),sim=desk.add({...A,origin:'sample'});
 const curr=desk.add(B);
 assert.equal(desk.rows().length,3);
 assert.equal(desk.get(next.key).after,undefined);
 assert.equal(desk.get(sim.key).after,undefined);
 assert.equal(M.identity(curr),M.identity(x));
 assert.notEqual(M.identity(curr),M.identity(next));
 assert.notEqual(M.identity(curr),M.identity(sim));
 assert.notEqual(M.identity({...x,tray:'A',round:'B-C'}),M.identity({...x,tray:'A-B',round:'C'}));
});
test('Bounded photo cache preserves active plates and allows a completed record to rotate out',()=>{
 const desk=M.roundBook(1);desk.add(A);
 assert.throws(()=>desk.add({...A,tray:'HL-03'}),/待配对/);
 desk.add(B);
 assert.equal(desk.add({...A,tray:'HL-03'}).tray,'HL-03');
 assert.equal(desk.rows().length,1);
 desk.clear();assert.equal(desk.last(),undefined);assert.equal(desk.rows().length,0);
});
test('Stable paired record IDs meet the existing Python plate service contract, including Chinese tray IDs',()=>{
 const scan=M.shot({...A,tray:'智慧餐厅_001.5',round:'B-A_F.67'});
 assert.match(M.identity(scan),/^tray-[a-zA-Z0-9-]{8,80}$/);
 assert.equal(M.identity(scan),M.identity({...scan,at:scan.at+1,g:321}));
 assert.notEqual(M.identity(scan),M.identity({...scan,round:'B-A_F.68'}));
});
