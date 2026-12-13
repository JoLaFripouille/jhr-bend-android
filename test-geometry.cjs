'use strict';
const assert=require('node:assert/strict');
const geo=require('./geometry.js');
const near=(a,b)=>{assert.equal(a.length,b.length);a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<.001,v+' ≠ '+b[i]));};
const tray={
  material:'Acier S235JRG2',base:[400,200],t:2,v:16,edges:Array.from({length:4},()=>[[42,90]]),
  cuts:[-150,150].flatMap(x=>[-60,60].map(y=>['circle',x,y,9])),
  corners:{gap:1,relief:'round',size:3}
};
const g=geo.calculate(tray);
assert.equal(g.radius,2.56);
near(g.flat,[476.567078,276.567078]);
assert.equal(g.lines.length,4);
assert.equal(g.holes.length,4);
assert.equal(g.approximateCuts,false);
near(geo.mesh(tray,0).dims,[...g.flat,2]);
near(geo.mesh(tray,1).dims,[400,200,42]);
for(let i=0;i<=8;i++){
  const m=geo.mesh(tray,i/8);
  assert.equal(m.meshes.length,5);
  assert.deepEqual(geo.contacts(tray,i/8),[]);
  for(const p of m.meshes){
    assert.ok(p.xyz.every(Number.isFinite));
    assert.ok(p.indices.every(j=>j<p.xyz.length/3));
  }
}
const u={base:[200,100],edges:[[[50,90],[50,90]],[],[],[]],t:1.5,v:12};
const c=['circle',-75,0,5];
assert.deepEqual(geo.targets(u,c),[[-1,-1],[0,1]]);
assert.equal(geo.calculate({...u,cuts:[c]}).holes.length,2);
for(const face of [[-1,-1],[0,1]]){
  const one=geo.calculate({...u,cuts:[[...c,...face]]});
  assert.equal(one.holes.length,1);
  assert.equal(one.holes[0][0][0]<-100,face[0]===0);
}
const notch=geo.calculate({...u,cuts:[['rect',-75,-52,-65,-46]]});
assert.equal(notch.holes.length,0);
assert.ok(notch.contour.length>4);
const interference={base:[200,150],t:2,v:16,edges:[[[30,90],[40,90],[50,90]],[],[],[]]};
assert.deepEqual(geo.contacts(interference,0),[]);
assert.deepEqual(geo.contacts(interference,1),[{a:[0,2],b:[-1,-1]}]);
assert.deepEqual(geo.calculate(interference).lines.map(l=>l.index),[2,1,0]);
const removed={...interference,trims:{'0/2/1':-5},cuts:[['rect',-72,-80,-49,74,-1,-1]]};
assert.deepEqual(geo.contacts(removed,1),[]);
assert.throws(()=>geo.calculate({...u,t:0}));
assert.throws(()=>geo.calculate({...u,edges:[[[2,90]],[],[],[]]}));
assert.equal(geo.calculate({...tray,material:'Aluminium'}).radius,2.24);
for(let side=0;side<4;side++){
  const d=geo.croquage(tray,side,0,20,90,7);
  const g=geo.calculate(d);
  assert.equal(g.lines.length,10);
  assert.equal(g.holes.length,4);
  assert.equal(g.approximateCuts,false);
  near(geo.mesh(d,1).dims,[400,200,42]);
  near(d.edges[side].map(p=>p[1]),[7.5,15,15,15,15,15,7.5]);
  const panels=geo.sectionView(d,side>>1).panels[side%2];
  for(const {segment:[[x,y],[u,v]]} of panels.slice(0,-1))
    near([Math.hypot(u-x,v-y)],[2*(20-g.radius)*Math.sin(Math.PI/24)]);
  assert.deepEqual(tray.edges[side],[[42,90]]);
}
for(const t of [2,3]){
  const source={...tray,t,edges:[[[80,90]],[],[],[]],cuts:[]};
  const form=geo.croquage(source,0,0,20,90);
  const g=geo.calculate(form),m=geo.passGroups(g)[0].measures;
  const total=m.reduce((sum,p)=>sum+p.pitch,0);
  assert.ok(Math.abs(total/(m.length-1)-t)<.15);
  assert.ok(Math.abs(total-Math.abs(g.lines[0].at-g.lines.at(-1).at))<=.000501);
  assert.ok(Math.abs(m.reduce((s,p)=>s+180-p.angle,0)-90)<.00001);
}
for(const side of [0,1,2,3])for(const direction of [-1,1]){
  const source={...tray,base:[80,100],edges:[[],[],[],[]],cuts:[]};
  const u=geo.croquage(source,side,0,20,direction*180,undefined,{before:65,after:40});
  const section=geo.sectionView(u,side>>1),panels=section.panels[side%2];
  const start=section.ends[1-side%2],end=section.ends[side%2];
  near([Math.abs(end[0]-start[0]),end[1]-start[1]],[25,direction*42]);
  near([Math.abs(panels[0].bend[0][0]-start[0])],[65]);
  near([Math.abs(panels.at(-1).segment[0][0]-end[0])],[40]);
  assert.equal(geo.calculate(u).lines.length,34);
}
const offsetBend={...u,edges:[[[70,90],[80,-90],[20,-90]],[],[],[]],trims:{'0/1/1':-3,'0/2/0':-2},
  projections:[[0,1,'X'],[0,2,'Y']]};
const faceted=geo.croquage(offsetBend,0,1,25,-90,5);
near(geo.sectionView(faceted,0).ends[0],geo.sectionView(offsetBend,0).ends[0]);
assert.deepEqual(faceted.projections,[[0,5,'X'],[0,6,'Y']]);
assert.equal(faceted.trims['0/5/1'],-3);
assert.equal(faceted.trims['0/6/0'],-2);
for(const args of [[1,90,7],[200,90,7],[20,180,7],[20,90,2],[20,90,3.5]])
  assert.throws(()=>geo.croquage(tray,0,0,...args));
console.log('Géométrie mobile vérifiée.');
