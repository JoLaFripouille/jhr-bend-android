'use strict';
const assert=require('node:assert/strict');
const geo=require('./geometry.js'),press=require('./press.js');
function near(a,b,tol=.001){
  assert.ok(Math.abs(a-b)<tol,'Écart : '+a+' au lieu de '+b);
}
function range(m,k){
  let lo=Infinity,hi=-Infinity;
  for(let i=k;i<m.xyz.length;i+=3){lo=Math.min(lo,m.xyz[i]);hi=Math.max(hi,m.xyz[i]);}
  return [lo,hi];
}
function check(d,g,p){
  const m=press.frame(d,g,p);
  for(const tool of ['die','punch','frame','gauge'])assert(m.meshes.some(b=>b.tool===tool));
  for (const body of m.meshes) {
    assert(body.xyz.every(Number.isFinite));
    assert(body.indices.every(i=>i<body.xyz.length/3));
    for(let k=0;k<3;k++){
      const [a,b]=range(body,k);
      assert(a>=m.center[k]-m.dims[k]/2-.001&&b<=m.center[k]+m.dims[k]/2+.001);
    }
    if(body.tool==='punch')near(range(body,2)[0],m.tip);
    if(body.tool==='die'){
      near(range(body,2)[1],0);
      let shoulder=Infinity;
      for(let j=0;j<body.xyz.length;j+=3){
        if(body.xyz[j+2]===0)shoulder=Math.min(shoulder,Math.abs(body.xyz[j+1]));
      }
      near(shoulder,d.v/2);
    }
  }
  assert.equal(m.triangles,m.meshes.reduce((n,x)=>n+x.indices.length/3,0));
  return m;
}
const base={base:[400,200],edges:[[],[],[],[]],t:2,v:16,material:'Acier S235JRG2'};
assert.equal(press.frame(base,geo.calculate(base),1).phase,'Sans pli');
for(const turn of [-90,90]){
  const d=geo.croquage({...base,edges:[[],[],[],[[120,turn]]]},3,0,60,turn,7);
  const g=geo.calculate(d);
  assert.equal(g.lines.length,7);
  for(let i=0;i<7;i++){
    const m=check(d,g,(i+1)/7);
    assert.equal(m.index,i);
    near(m.angle,i===0||i===6?172.5:165);
    near(m.foldProgress,(i+1)/7);
  }
}
for(const side of [0,1,2,3])for(const turn of [-150,-90,-40,40,90,150]){
  const d={...base,edges:base.edges.map((a,i)=>i===side?[[55,turn]]:a)};
  const g=geo.calculate(d);
  near(check(d,g,0).angle,180);
  for(const progress of [.23,.4,.6,.76]){
    const m=check(d,g,progress);
    const active=m.meshes.find(b=>b.side===side);
    let touch=false;
    for(let j=0;j<active.xyz.length;j+=3){
      const y=active.xyz[j+1],z=active.xyz[j+2];
      if(Math.abs(y)<.001&&Math.abs(z-m.tip)<.001)touch=true;
    }
    assert.ok(touch,'Le poinçon est décentré, côté '+side+' angle '+turn);
  }
  const done=check(d,g,1);
  near(done.angle,180-Math.abs(turn));
  near(done.foldProgress,1);
  assert(done.opening>0);
}
for(const side of [0,1,2,3])for(const turn of [-90,90]){
  const d=geo.croquage({...base,edges:base.edges.map((a,i)=>i===side?[[120,turn]]:a)},side,0,60,turn,7);
  const g=geo.calculate(d),order=press.splitCroquage(g);
  assert.deepEqual(order,[0,1,2,6,5,4,3]);
  const setup={...press.single(g),order};
  for(let i=0;i<7;i++){
    const f=press.frame(d,g,(i+.65)/7,setup);
    const m=f.meshes.find(m=>m.side===side&&m.index===6-order[i]);
    assert.ok(m.xyz.some((v,j)=>j%3===1&&Math.abs(v)<.001&&Math.abs(m.xyz[j+1]-f.tip)<.001),'Passe décentrée '+[side,turn,i]);
  }
  if(side===3&&turn===90){
    for(const passMode of ['straight','split','auto']){
      const r=press.review({...d,passMode});
      if(passMode==='split'){
        assert.deepEqual(r.setup.order,order);
        assert.equal(r.events.length,0);
        for(let i=1;i<7;i++)for(let j=0;j<120;j++){
          const f=press.frame(d,g,(i+.31*j/120)/7,r.setup);
          assert.equal(press.toolContacts(f).length,0);
        }
      }else assert.equal(r.events.length,0);
    }
  }
}
for(const turn of [90,180]){
  const d=geo.croquage({...base,v:12},1,0,20,turn,undefined,{before:65,after:40});
  const g=geo.calculate(d),n=g.lines.length,mid=Math.floor(n/2);
  const at=(i,t,setup)=>press.frame(d,g,(i+t)/n,setup);
  assert.equal([...press.sequences(g)].length,1);
  const withOther=geo.calculate({...d,edges:[[[25,90]],d.edges[1],[],[]]});
  assert.equal([...press.sequences(withOther)].length,2);
  near(at(n-1,.4).support.rear,0);
  const first=at(0,0);
  near(first.support.front,0);near(first.support.rear,0);
  const second=at(1,.4);
  assert.ok(second.support.front>.1);near(second.support.rear,0);
  assert.match(second.support.label,/avant jeu/);
  for(let i=1;i<n;i++){
    const previous=at(i-1,1),finish=at(i,.4);
    near(at(i,.49).ratio,0);
    near(at(i,.49).gauge-at(i,.4687).gauge,5*((.49-.4687)/.0414)**2*(3-2*(.49-.4687)/.0414));
    near(at(i,.6).gauge-range(at(i,.6).meshes.find(m=>m.side===-1),1)[1],5);
    for(const t of [.4687,.6,.83]){
      const f=at(i,t);
      assert.ok(f.seat);
      near(f.support.front,0);near(f.support.rear,0);
      if(t===.4687)near(f.ratio,0);
    }
    for(const t of [.02,.15,.28]){
      const m=at(i,t);
      assert(m.advance);
      const back=m.meshes.find(part=>part.side===-1);
      near(m.gauge,range(back,1)[1]);
      assert(m.gauge<=previous.gauge+.01&&m.gauge>=finish.gauge-.01);
      assert(m.gaugeZ>=-.01&&m.gaugeZ<=previous.gaugeZ+.01);
      const nose=m.meshes.find(part=>part.tool==='gauge');
      near(range(nose,1)[0],m.gauge);near(range(nose,2)[0],m.gaugeZ-1);
    }
  }
  near(at(n-1,.4).gauge,65+(g.radius+.44*d.t)*Math.abs(g.lines.at(-1).turn)*Math.PI/360);
  const setup={...press.single(g),order:press.splitCroquage(g)};
  assert(!at(mid,.15,setup).advance);
  assert(at(mid+1,.15,setup).advance);
  const last=at(n-1,.4,setup);
  assert(last.support.front>.5&&last.support.rear>.5);
  near(last.support.front,last.support.rear);
  if(turn===180)assert(press.toolContacts(at(n-1,.7,setup)).some(c=>c.tool==='punch'));
}
const tray={...base,edges:[[[45,90],[20,-90]],[[42,90]],[[50,-90]],[[55,90]]],
  cuts:[['circle',0,0,9]],corners:{gap:1,relief:'round'}};
const g=geo.calculate(tray);
const n=g.lines.length;
for(let i=1;i<n;i++){
  const done=check(tray,g,i/n);
  const resumed=check(tray,g,(i+1e-6)/n);
  assert.equal(done.index,i-1);assert.equal(resumed.index,i);
  assert.equal(resumed.phase,'Transfert');
  for(const [j,m] of done.meshes.entries())m.xyz.forEach((v,k)=>near(v,resumed.meshes[j].xyz[k]));
  const mid=check(tray,g,(i+.16)/n);
  near(mid.foldProgress,i/n);
  const before=done.meshes[0].xyz,after=mid.meshes[0].xyz;
  for(let j=3;j<before.length;j+=3){
    const dist=x=>Math.hypot(x[j]-x[0],x[j+1]-x[1],x[j+2]-x[2]);
    near(dist(before),dist(after));
  }
}
assert.throws(()=>press.frame(tray,g,NaN));
console.log('Presse mobile : centrage, angles, outils et transferts vérifiés.');

const fixed={...base,edges:[[[42,90]],[[42,90]],[[42,90]],[[42,90]]]};
const spec=geo.calculate(fixed);
const setup=press.layout(spec);
assert.equal(setup.stations.length,2);
assert.notEqual(setup.byFold[0],setup.byFold[2]);
for(const p of [0,.45,.51,.55,.65,1]){
  const m=check(fixed,spec,p);
  for(const kind of ['punch','die']){
    const ranges=m.meshes.filter(b=>b.tool===kind).map(b=>range(b,0));
    assert.equal(ranges.length,2);
    setup.stations.forEach(({x,span},i)=>{
      near(ranges[i][0],x-span/2);near(ranges[i][1],x+span/2);
    });
  }
  assert.ok(m.meshes.some(b=>b.tool==='frame'&&range(b,0)[1]-range(b,0)[0]===3050));
}
assert.ok(press.layout(geo.calculate({...fixed,base:[2800,600]})).error);
console.log('Deux postes fixes, transfert et dépassement vérifiés.');

{
const tray={v:16,t:2,material:'Acier S235JRG2',base:[400,200],edges:Array.from({length:4},()=>[[42,90]])};
{
  const u=geo.croquage({...base,base:[65,150],v:12,dieAngle:78,punchRef:'TP00009',reversePunch:true,tangent:true},1,0,20,180,undefined,{before:43,after:38});
  const gu=geo.calculate(u),r=press.review(u);
  assert.ok(r.turnover);
  assert.deepEqual(r.events,[]);
  assert.deepEqual(r.setup.order,press.splitCroquage(gu));
  assert.deepEqual(r.setup.manual,[]);
  for(let k=0;k<=1000;k++){
    const f=press.frame(u,gu,(17+.31*k/1000)/34,r.setup);
    assert.deepEqual(press.toolContacts(f),[]);
  }
}
for(const [t,count] of [[2,93],[3,63]]){
  const u=geo.croquage({...base,t,v:12,tangent:true},1,0,58,180,count,{before:16,after:16});
  const gu=geo.calculate(u),order=press.splitCroquage(gu,'pitch',false,true,true);
  const mid=(count-1)/2,k=t===2?10:7;
  const expected=[];
  for(let i=k;i>0;i--)expected.push(mid-i,mid+i);
  expected.push(mid);
  assert.deepEqual(order.slice(-expected.length),expected);
  const lines=geo.calculate({...u,simOrder:order}).lines;
  for(let i=0;i<2*k;i++)assert.equal(!!lines[count-expected.length+i].flip,!!(i%2));
}
const grouped=press.review(tray);
assert.equal(grouped.setup.stations.length,1);
assert.deepEqual(grouped.events,[]);
assert.deepEqual(press.review({...tray,v:20,punchRef:'TP00003'}).events,[]);
const reverse={...tray,base:[700,160],v:20,punchRef:'TP00003',edges:[[[45,-90]],[[42,90]],[[50,90]],[[50,90]]]};
const short=press.review(reverse);
assert.equal(short.setup.stations.length,1);
assert.ok(short.setup.stations[0].inset);
assert.deepEqual(short.events,[]);
const asymmetric={...reverse,base:[700,200],t:3,corners:{gap:1,relief:'round'},
  edges:[[[90,90],[30,90],[99,-90]],[[50,90],[75,90],[50,-90]],[[50,-90]],[]]};
const orders=Array.from(press.sequences(geo.calculate(asymmetric)));
assert.equal(new Set(orders.map(o=>o.join())).size,140);
assert.ok(orders.every(o=>o.filter(i=>i<3).join()==='0,1,2'&&o.filter(i=>i>=3&&i<6).join()==='3,4,5'));
const optimized=press.review(asymmetric);
assert.deepEqual(optimized.setup.order,[6,0,1,2,3,4,5]);
assert.deepEqual(optimized.events,[]);
assert.equal(optimized.setup.stations.length,1);
assert.deepEqual(optimized.setup.byFold.map(s=>Math.sign(s.x)),[0,-1,-1,-1,1,1,1]);
assert.equal(optimized.setup.stations[0].x,0);
assert.ok(optimized.setup.byFold.every(s=>s.span===optimized.setup.stations[0].span));
assert.equal(asymmetric.simOrder,undefined);
const original=geo.calculate(asymmetric);
for(let i=0;i<=2800;i++){
  const f=press.frame(asymmetric,original,i/2800,optimized.setup,true);
  assert.deepEqual(press.toolContacts(f),[]);
}
const tilted={...tray,t:3,v:20,punchRef:'TP00003',edges:[[[55,90],[80,90]],[[42,90]],[],[]]};
const alternative=press.review(tilted),specTilt=geo.calculate(tilted);
assert.ok(alternative.setup.paths[1].entryTilt);
assert.ok(alternative.events.some(e=>e.phase==='Pliage'));
let blocked=false;
for(let k=1;k<480;k++){
  const p=(1+.31*k/480)/3;
  blocked||=press.toolContacts(press.frame(tilted,specTilt,p,press.single(specTilt),true)).length>0;
  assert.deepEqual(press.toolContacts(press.frame(tilted,specTilt,p,alternative.setup,true)),[]);
}
assert.ok(blocked);
const tall={...tray,edges:[[[130,90],[80,90]],[[42,90]],[[50,90]],[[50,90]]]};
const collision=press.review(tall);
const transfer=collision.events.find(e=>e.phase==='Transfert'&&e.tool==='punch');
assert.ok(transfer);
const replay=press.frame(tall,geo.calculate(tall),transfer.p,collision.setup);
assert.ok(press.toolContacts(replay).some(h=>h.tool==='punch'));
assert.ok(replay.meshes.some(m=>!m.tool&&m.contact));
assert.ok(replay.meshes.some(m=>m.tool==='punch'&&m.contact));
console.log('Poste commun et collision au transfert vérifiés.');
}
