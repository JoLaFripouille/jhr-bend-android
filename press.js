// Presse illustrative, millimètres. X ligne du pli, Y vers les butées, Z vers le haut.
// Ne modélise ni efforts, ni interférences machine, ni déformation élastique.
(function(root) {
'use strict';
const rad=Math.PI/180;
const three=()=>root.THREE||require('three');
const geometry=()=>root.BendGeo||require('./geometry.js');
const clamp=t=>Math.max(0,Math.min(1,t));
function smooth(t){t=clamp(t);return t*t*(3-2*t);}

// p dans [0,1] couvre la séquence entière dans l'ordre g.lines.
// Chaque intervalle (i/n,(i+1)/n] finit sur le pli i, poinçon relevé.
// La durée visuelle est normalisée, sans prétention de temps machine.
// Pour commander BendGeo.mesh et contacts, utiliser foldProgress et non p.
function timing(g,p){
  if(!Number.isFinite(p))throw Error('Avancement invalide.');
  const n=g.lines.length;
  if(!n)return {index:-1,phase:'Sans pli',foldProgress:1,angle:180,ratio:0,transfer:1,opening:1};
  const amount=clamp(p)*n;
  const index=Math.max(0,Math.ceil(amount-1e-10)-1);
  const local=clamp(amount-index);
  const start=index ? .31 : 0;
  const cycle=(local-start)/(1-start);
  const transfer=start?clamp(local/start):1;
  const arc=arcOf(g,g.lines[index]),begin=arc ? .29:.23;
  const ratio=smooth((cycle-begin)/(.76-begin));
  const stopOffset=arc?5*(smooth((cycle-.23)/.06)-smooth((cycle-.81)/.16)):0;
  const opening=1-smooth(cycle/.23)+smooth((cycle-.76)/.24);
  const phase=cycle<0?'Transfert':cycle<.23?'Approche':cycle<begin?'Recul butée':cycle<.76?'Pliage':'Remontée';
  return {index,phase,stopOffset,foldProgress:(index+ratio)/n,ratio,transfer,opening,
    angle:180-Math.abs(g.lines[index].turn)*ratio};
}

// Identifier l'arc dans l'ordre géométrique, même après permutation des passes.
const arcMap=new WeakMap();
function arcOf(g,line){
  if(!arcMap.has(g)){
    const lines=g.lines.slice().sort((a,b)=>a.side-b.side||b.index-a.index);
    const map=new Map();
    for(const group of geometry().passGroups({lines}))
      for(let j=group.start;j<=group.end;j++)map.set(lines[j],group);
    arcMap.set(g,map);
  }
  return arcMap.get(g).get(line);
}
// En croquage, conserver le droit non formé côté butées.
const reversed=(g,line)=>Boolean(line.flip)!==Boolean(arcOf(g,line));
function feed(g,setup,i){
  const a=g.lines[i-1],b=g.lines[i];
  if(!a||!b||!arcOf(g,a)||arcOf(g,a)!==arcOf(g,b)||Math.abs(a.index-b.index)!==1||
     Boolean(a.flip)!==Boolean(b.flip)||setup.paths?.[i])return false;
  const from=setup.byFold[i-1],to=setup.byFold[i];
  return from.x===to.x&&from.span===to.span;
}
// Comme dans SheetPress, la fibre médiane du pli actif est centrée entre
// les épaules de matrice. La grande aile est orientée vers le devant.
function pose(d,g,line,progress){
  const T=three();
  const axis=line.side>>1,dir=line.side%2?1:-1,up=Math.sign(line.turn);
  const angle=Math.abs(line.turn)*rad;
  const a=angle*progress/2,cs=Math.cos(a),sn=Math.sin(a);
  const flatArc=angle*(g.radius+.44*d.t);
  const arc=flatArc*(1-progress)+(g.radius+d.t/2)*angle*progress;
  const r=a?arc/(2*a):0;
  const depth=dir*line.at-flatArc/2+(a?r*sn:arc/2);
  const high=2*r*Math.sin(a/2)**2;
  const outer=r+d.t/2;
  // Tangence sur un flanc droit, ou sur le rayon si celui-ci recouvre le V.
  const h=d.v/2;
  const bottom=outer*sn>h ? -h*h/(outer+Math.sqrt(outer*outer-h*h)):
    -outer*2*Math.sin(a/2)**2-(h-outer*sn)*Math.tan(a);
  const mid=(line.a[1-axis]+line.b[1-axis])/2;
  const sx=dir*up*(axis?1:-1);
  const matrix=new T.Matrix4().set(
    axis?sx:0,axis?0:sx,0,-mid*sx,
    axis?0:dir*cs,axis?dir*cs:0,up*sn,-cs*depth-sn*high,
    axis?0:-dir*sn,axis?-dir*sn:0,up*cs,bottom+d.t/2+sn*depth-cs*high,
    0,0,0,1
  );
  if(line.origin){
    const [u,z,beta]=line.origin,ca=Math.cos(beta),sa=Math.sin(beta);
    const shift=dir*line.at-flatArc/2-u*ca-z*sa;
    const local=new T.Matrix4().set(
      axis?1:ca,0,axis?0:dir*sa,axis?0:dir*shift,
      0,axis?ca:1,axis?dir*sa:0,axis?dir*shift:0,
      axis?0:-dir*sa,axis?-dir*sa:0,ca,u*sa-z*ca,
      0,0,0,1);
    matrix.multiply(local);
  }
  if(reversed(g,line))matrix.premultiply(new T.Matrix4().makeRotationZ(Math.PI));
  return {matrix,bottom};
}

// Une rotation rigide entre les deux repères conserve la forme des plis.
// Le dégagement en avant accompagne le retournement de la tôle.
function transfer(sheet,before,after,t,clearance,path,advance=false){
  const T=three(),center=new T.Vector3(...sheet.center);
  // Basculer autour de la ligne du pli pendant le dégagement uniquement.
  // Les deux poses de travail restent inchangées.
  if(path?.exitTilt)before=new T.Matrix4().makeRotationX(rad*path.exitTilt*smooth(t/.12)).multiply(before);
  if(path?.entryTilt)after=new T.Matrix4().makeRotationX(rad*path.entryTilt*smooth((1-t)/.12)).multiply(after);
  const from=center.clone().applyMatrix4(before);
  const to=center.clone().applyMatrix4(after);
  // Si le trajet direct touche, séparer levée, retrait, pivot, avance et pose.
  const f=advance?smooth(t):path?smooth((t-.32)/.36):smooth((t-.2)/.6);
  if(path)clearance=Math.max(clearance,Math.max(from.y,to.y)+Math.hypot(...sheet.dims)/2+60);
  const rotation=new T.Quaternion().setFromRotationMatrix(before)
    .slerp(new T.Quaternion().setFromRotationMatrix(after),f);
  const move=path?smooth((t-.12)/.2)-smooth((t-.68)/.2):smooth((t-.05)/.2)-smooth((t-.75)/.2);
  const lift=smooth(t/.12)-smooth((t-.88)/.12);
  const dest=from.lerp(to,f);
  if(advance){
    // Pendant la bascule, la corde interpolée coupe l’épaule du V.
    // Accompagner la rotation en hauteur selon le pas et l’angle de la passe.
    const delta=new T.Quaternion().setFromRotationMatrix(before)
      .angleTo(new T.Quaternion().setFromRotationMatrix(after));
    dest.z+=2*f*(1-f)*advance*delta;
  }else{
    dest.y-=move*clearance;
    dest.z+=lift*(path?path.exit+(path.entry-path.exit)*f:20);
  }
  return new T.Matrix4().makeRotationFromQuaternion(rotation)
    .setPosition(dest.sub(center.applyQuaternion(rotation)));
}
function transform(sheet,matrix){
  const p=new (three().Vector3)();
  for(const {xyz} of sheet.meshes){
    for(let i=0;i<xyz.length;i+=3)p.fromArray(xyz,i).applyMatrix4(matrix).toArray(xyz,i);
  }
}

// Extrusion d'une coupe YZ. Sommets séparés par face pour les arêtes vives.
function extrude(tool,span,section,xCenter=0){
  const T=three();
  const points=section.map(([y,z])=>new T.Vector2(y,z));
  if(T.ShapeUtils.isClockWise(points))points.reverse();
  const cap=T.ShapeUtils.triangulateShape(points,[]);
  const xyz=[],indices=[];
  const x=xCenter-span/2,X=xCenter+span/2;
  for(const u of [x,X]) {
    const off=xyz.length/3;
    for(const p of points)xyz.push(u,p.x,p.y);
    for(const [a,b,c] of cap){
      if(u===x)indices.push(off+a,off+c,off+b);
      else indices.push(off+a,off+b,off+c);
    }
  }
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length],n=xyz.length/3;
    xyz.push(x,a.x,a.y,x,b.x,b.y,X,b.x,b.y,X,a.x,a.y);
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  return {tool,sectionCount:points.length,capCount:cap.length,side:-2,index:-2,xyz:new Float32Array(xyz),indices:new Uint32Array(indices)};
}

const block=(tool,span,y1,z1,y2,z2,x=0)=>extrude(tool,span,[[y1,z1],[y2,z1],[y2,z2],[y1,z2]],x);
const width=line=>Math.abs(line.b[1-(line.side>>1)]-line.a[1-(line.side>>1)]);
// Desktop LVD shapes in the mobile coordinate system (Y toward stops).
const catalogue=root.BendTools||require('./tools.js');
const templates=new Map();
function finger(meshes,x,y,sign,height){
  if(!templates.has(sign)){
    const parts=[];
    function plan(outline,bottom,top){
      const shape=outline.map(([u,v])=>[sign*(49-u),v]);
      const m=extrude('gauge',top-bottom,shape,(top+bottom)/2);
      const a=m.xyz;
      for(let j=0;j<a.length;j+=3){
        const z=a[j];a[j]=a[j+1];a[j+1]=a[j+2];a[j+2]=z;
      }
      parts.push(m);
    }
    const {nose,base,step,side}=catalogue.finger;
    plan(nose,-1,8);plan(base,-1,8);plan(step,8,17);plan(side,8,17);
    plan([[24,88],[74,88],[74,132],[89,132],[89,150],[9,150],[9,132],[24,132]],-1,17);
    parts.push(extrude('gauge',94,[[675,-44],[270,-44],[270,4],[150,4],[150,20],[175,26],[675,26]]));
    parts.push(block('frame',88,310,-56,385,-44));
    templates.set(sign,parts);
  }
  for(const m of templates.get(sign)){
    const a=m.xyz.slice();
    for(let i=0;i<a.length;i+=3){a[i]+=x;a[i+1]+=y;a[i+2]+=height;}
    meshes.push({...m,xyz:a});
  }
}
const machine={name:'LVD Easy-Form 110/30',length:3050};
function layout(g,requested){
  const spans=g.lines.map(width);
  const stations=[];
  for(const span of [...spans].sort((a,b)=>a-b)){
    if(!stations.length||span-stations.at(-1).span>0.01)stations.push({span});
  }
  if(requested)stations.splice(0,stations.length,...requested.map(span=>({span})));
  stations.reverse();
  const total=stations.reduce((sum,s)=>sum+s.span,0);
  const gap=stations.length<2?0:Math.min(265,(machine.length-total)/(stations.length-1));
  if(total>machine.length||stations.length>1&&gap<100){
    return {stations:[],error:'Montage fixe impossible sur 3 050 mm · changement de poste à prévoir'};
  }
  let x=-(total+gap*(stations.length-1))/2;
  for(const station of stations){
    station.x=x+station.span/2;
    x+=station.span+gap;
  }
  return {stations,byFold:spans.map(span=>stations.findLast(s=>s.span>=span-.01))};
}
const profiles=new Map(),cellsByProfile=new WeakMap();
function cachedProfile(key,create){
  if(!profiles.has(key)){
    if(profiles.size>=128)profiles.delete(profiles.keys().next().value);
    profiles.set(key,create());
  }
  return {...profiles.get(key)};
}
function dieProfile(opening,angle){
  const v=opening/2,slope=Math.tan(angle/2),half=({16:25,20:30,24:32}[opening]||Math.max(20,opening+10))/2;
  const bottom=v/slope<90?[[0,-v/slope]]:[[v-89*slope,-89],[89*slope-v,-89]];
  return [[-half,-90],[half,-90],[half,0],[v,0],...bottom,[-v,0],[-half,0]];
}
function hardware(meshes,ref,opening,stations,tip,gauge,angle,xStop,spread,scan,gaugeZ=0,reverse=false){
  const beam=machine.length;
  if(!scan){
  meshes.push(block('frame',beam,-60,-200,60,-90));
  const holder=[[-32,159],[-10.35,159],[-10.35,196],[10.35,196],[10.35,159],[32,159],[48,198],[48,214],[-48,214],[-48,198]];
  meshes.push(extrude('frame',beam,holder.map(([y,z])=>[y,z+tip])));
  meshes.push(block('frame',beam,-54,tip+214,54,tip+282));
  meshes.push(block('frame',beam,gauge+278,-90,gauge+658,-56));
  }
  const profile=catalogue.punches[ref].section;
  const tang=[[10,0],[10,17],[6.5,20.5],[6.5,22],[10,25.5],[10,35],[9,36]];
  for(const {span,x} of stations){
    meshes.push(cachedProfile(['d',opening,angle,span,x].join(),()=>extrude('die',span,dieProfile(opening,angle),x)));
    meshes.push(cachedProfile(['p',ref,tip,span,x,reverse].join(),()=>extrude('punch',span,profile.map(([y,z])=>[reverse?y:-y,z+tip]),x)));
    // Le rendu recentre ses tampons en place, le calcul conserve les originaux.
    if(!scan)for(const m of meshes.slice(-2))m.xyz=m.xyz.slice();
    if(!scan)meshes.push(extrude('holder',span,[...tang,...tang.slice().reverse().map(([y,z])=>[-y,z])].map(([y,z])=>[y,z+159+tip]),x));
  }
  if(!scan)for(const sign of [-1,1])finger(meshes,sign*spread+xStop,gauge,sign,gaugeZ);
}

function bounds(meshes){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  let triangles=0;
  for(const {xyz,indices} of meshes){
    triangles+=indices.length/3;
    for(let i=0;i<xyz.length;i++){
      const k=i%3;
      lo[k]=Math.min(lo[k],xyz[i]);hi[k]=Math.max(hi[k],xyz[i]);
    }
  }
  return {meshes,triangles,dims:hi.map((x,i)=>x-lo[i]),center:hi.map((x,i)=>(x+lo[i])/2)};
}
function gaugeDepth(d,g,line){
  const turn=Math.abs(line.turn)*rad;
  const back=(a)=>(g.radius+d.t)*Math.tan(Math.min(a,Math.PI/2)/2);
  if(reversed(g,line)){
    const length=line.index?d.edges[line.side][line.index-1][0]:d.base[line.side>>1];
    const inner=line.index?d.edges[line.side][line.index-1]:d.edges[line.side^1][0];
    const a=inner?Math.abs(inner[1])*rad:0;
    return length-back(turn)-back(a)+(g.radius+.44*d.t)*turn/2;
  }
  const next=d.edges[line.side][line.index+1];
  let straight=line.length-back(turn);
  if(next){
    const a=Math.abs(next[1])*rad;
    straight+=Math.sin(Math.min(a,Math.PI/2))*(g.radius+d.t)-back(a);
  }
  return straight+(g.radius+.44*d.t)*turn/2;
}
// frame.opening : course résiduelle du poinçon au-dessus de la tôle en mm.
// frame.tip : hauteur du nez par rapport au plan des épaules de matrice.
function toolChoice(d,g){
  const acute=g.lines.some(l=>Math.abs(l.turn)>102);
  const angle=[30,78].includes(d.dieAngle)?d.dieAngle:acute&&d.v<=50?30:78;
  const ref=Object.hasOwn(catalogue.punches,d.punchRef)?d.punchRef:acute?'TP00009':'TP00001';
  return {angle,ref};
}
// Bascule autour de la ligne du pli, conservée au début du transfert suivant.
function releasePose(matrix,move,opening,travel){
  if(!move)return;
  const T=three(),lift=Math.min(move.height,opening*travel*.93);
  const pivot=smooth((opening*travel-lift)/20);
  const rotation=new T.Matrix4().makeRotationX(move.angle*rad*pivot);
  rotation.elements[13]=(move.shift||0)*smooth((opening*travel-lift-20)/45);
  rotation.elements[14]=lift;
  matrix.premultiply(rotation);
}
// Les transferts et les remontées conservent la même géométrie locale.
const rigidSheets=new WeakMap();
function scanSheet(d,g,progress){
  let cache=rigidSheets.get(g);
  if(!cache)rigidSheets.set(g,cache=new Map());
  if(!cache.has(progress)){
    if(cache.size>=12)cache.delete(cache.keys().next().value);
    cache.set(progress,geometry().mesh(d,progress));
  }
  const sheet=cache.get(progress);
  return {...sheet,meshes:sheet.meshes.map(m=>({...m,xyz:m.xyz.slice()}))};
}
function sectionGap(sheet,x){
  function gap(y){
    let z=Infinity;
    for(const {xyz:v,indices} of sheet.meshes){
      for(let j=0;j<indices.length;j+=3){
        const i=indices[j]*3,k=indices[j+1]*3,l=indices[j+2]*3;
        const dx=v[k]-v[i],dy=v[k+1]-v[i+1],ex=v[l]-v[i],ey=v[l+1]-v[i+1];
        const det=dx*ey-dy*ex;
        if(Math.abs(det)<1e-10)continue;
        const u=((x-v[i])*ey-(y-v[i+1])*ex)/det;
        const w=((y-v[i+1])*dx-(x-v[i])*dy)/det;
        if(u< -1e-7||w< -1e-7||u+w>1.0000001)continue;
        z=Math.min(z,v[i+2]+u*(v[k+2]-v[i+2])+w*(v[l+2]-v[i+2]));
      }
    }
    return z===Infinity?null:Math.abs(z)<.0001?0:z;
  }
  return gap;
}
// Mise en appui géométrique autour du nez, sur la section du pli actif.
// Résoudre à nouveau pendant le pliage car les facettes changent d’appui.
function seatArc(sheet,x,h,tip,fraction){
  const T=three(),gap=sectionGap(sheet,x);
  const a=gap(-h),b=gap(h);
  if(a===null||b===null||Math.max(Math.abs(a),Math.abs(b))>h)return null;
  let front=a,rear=b;
  const dzA=a*(1-fraction),dzB=b*(1-fraction);
  const original=sheet.meshes.map(m=>m.xyz.slice());
  const restore=()=>sheet.meshes.forEach((m,i)=>m.xyz=original[i]);
  for(let i=0;i<8;i++){
    const u=front-dzA,v=rear-dzB;
    if(Math.max(Math.abs(u),Math.abs(v))<.0005)return {tip,front,rear};
    const angle=Math.atan((u-v)/(2*h));
    const m=new T.Matrix4().makeRotationX(angle);
    m.elements[13]=Math.sin(angle)*tip;
    m.elements[14]=tip*(1-m.elements[10])-(u+v)/2;
    transform(sheet,m);
    tip-=(u+v)/2;
    front=gap(-h);rear=gap(h);
    if(front===null||rear===null)break;
  }
  restore();
  return null;
}
// Coupe au milieu du plus long tronçon du pli avant la prise de chaque
// passe. La pose comprend les plis déjà formés et le retournement éventuel.
// Cette mesure locale n'intervient ni dans la pose ni dans les collisions.
const initialSupports=new WeakMap();
function initialSupport(d,g,index){
  const line=g.lines[index];
  if(initialSupports.has(line))return initialSupports.get(line);
  const axis=1-(line.side>>1);
  const length=([a,b])=>Math.abs(a[axis]-b[axis]);
  const [a,b]=line.segments.reduce((best,p)=>length(p)>length(best)?p:best);
  const matrix=pose(d,g,line,0).matrix;
  const x=matrix.elements[axis*4]*(a[axis]+b[axis])/2+matrix.elements[12];
  const sheet=geometry().mesh(d,index/g.lines.length);
  transform(sheet,matrix);
  const gap=sectionGap(sheet,x);
  const front=gap(-d.v/2),rear=gap(d.v/2);
  const close=g.lines.some(p=>p!==line&&p.side===line.side&&Math.abs(line.at-p.at)<d.v);
  const describe=value=>value===null?'sans matière':!value?'en appui':
    (value<0?'sous le plan de ':'jeu ')+(Math.abs(value)<.005?'< 0,01':Math.abs(value).toFixed(2).replace('.',','))+' mm';
  const label=!close&&front===0&&rear===0?'':front===0&&rear===0?'Appui initial sur les deux épaules du V':
    'Appui initial du V · avant '+describe(front)+' · arrière '+describe(rear);
  const support={front,rear,label,x};
  initialSupports.set(line,support);
  return support;
}
// Coordonnées de la rive présentée aux doigts dans le repère de presse.
// En cas de retournement, interpoler les deux positions de travail sans
// emmener les doigts avec la pièce pendant le dégagement.
function arcGauge(d,g,sheet,line,matrix){
  const opposite=reversed(g,line);
  let side=opposite?line.side^1:line.side;
  const last=d.edges[side].length-1;
  if(last<0)side=-1;
  const edge=sheet.meshes.find(m=>m.side===side&&(side<0||m.index===last));
  if(!edge)return [gaugeDepth(d,g,line),0];
  const e=matrix?.elements,v=edge.xyz;
  let stop=-Infinity,height=Infinity;
  for(let i=0;i<v.length;i+=3){
    const y=e?e[1]*v[i]+e[5]*v[i+1]+e[9]*v[i+2]+e[13]:v[i+1];
    if(y<stop-.0001)continue;
    const z=e?e[2]*v[i]+e[6]*v[i+1]+e[10]*v[i+2]+e[14]:v[i+2];
    height=y>stop+.0001?z:Math.min(height,z);
    stop=Math.max(stop,y);
  }
  return [stop,height];
}
function frame(d,g,p,setup=layout(g),scan=false){
  if(setup.order){
    d={...d,simOrder:setup.order};
    g=geometry().calculate(d);
  }
  const time=timing(g,p);
  const sheet=scan&&(time.ratio===0||time.ratio===1)?scanSheet(d,g,time.foldProgress):geometry().mesh(d,time.foldProgress);
  if(time.index<0)return {...sheet,...time,opening:0};
  const {stations,byFold,error}=setup;
  if(error)return {...sheet,...time,error,stations};
  const station=byFold[time.index],span=station.span;
  const line=g.lines[time.index];
  const current=pose(d,g,line,time.ratio);
  const clearance=Math.max(50,Math.min(150,Math.max(...g.flat)*.14));
  current.matrix.elements[12]+=station.x;
  if(time.phase==='Remontée')releasePose(current.matrix,setup.release?.[time.index],time.opening,clearance-current.bottom);
  let xStop=station.x,spread=Math.max(50,width(line)*.32);
  let stop=gaugeDepth(d,g,line),matrix=current.matrix;
  const retract=Math.max(22,d.v);
  let gauge=stop+retract*(time.phase==='Remontée'?1:smooth(time.ratio*6));
  let gaugeZ=0;
  const advance=feed(g,setup,time.index);
  if(time.transfer<1){
    const previous=g.lines[time.index-1];
    const start=pose(d,g,previous,1);
    const t=time.transfer;
    const movement=smooth((t-.18)/.64);
    const priorStop=gaugeDepth(d,g,previous);
    const prior=byFold[time.index-1];
    start.matrix.elements[12]+=prior.x;
    releasePose(start.matrix,setup.release?.[time.index-1],1,clearance-start.bottom);
    xStop=prior.x+(station.x-prior.x)*movement;
    spread=Math.max(50,width(previous)*.32)*(1-movement)+spread*movement;
    gauge=priorStop*(1-movement)+stop*movement+retract*(1-smooth((t-.82)/.18));
    if(!scan&&!advance&&(arcOf(g,previous)||arcOf(g,line))){
      const [y0,z0]=arcOf(g,previous)?arcGauge(d,g,sheet,previous,start.matrix):[priorStop+retract,0];
      const [y1,z1]=arcOf(g,line)?arcGauge(d,g,sheet,line,current.matrix):[stop,0];
      gauge=y0+(y1-y0)*movement+retract*(smooth(t/.18)-smooth((t-.82)/.18));
      gaugeZ=z0+(z1-z0)*movement;
    }
    matrix=transfer(sheet,start.matrix,current.matrix,t,Math.hypot(...sheet.dims)*.55+60,setup.paths?.[time.index],advance?Math.abs(previous.at-line.at):0);
  }
  transform(sheet,matrix);
  const {angle,ref}=toolChoice(d,g);
  let tip=d.t+current.bottom*(1-time.opening)+clearance*time.opening;
  let seat=null;
  if(arcOf(g,line)&&time.transfer===1&&!setup.release?.[time.index]){
    const fraction=clamp(1-time.opening/.22);
    const contact=d.t+current.bottom;
    if(fraction>0){
      const initial=initialSupport(d,g,time.index);
      seat=seatArc(sheet,station.x+initial.x,d.v/2,contact,fraction);
    }
    if(seat||fraction===0)tip=(seat?.tip??contact)+(clearance-current.bottom)*clamp((time.opening-.22)/.78);
  }
  if(scan){
    hardware(sheet.meshes,ref,d.v,stations,tip,gauge,angle*rad,xStop,spread,true,0,d.reversePunch);
    return {meshes:sheet.meshes,tip,...time};
  }
  const view=bounds(sheet.meshes);
  if(arcOf(g,line)&&(time.transfer===1||advance))[gauge,gaugeZ]=arcGauge(d,g,sheet,line);
  if(arcOf(g,line)&&time.transfer===1)gauge+=time.stopOffset;
  const manual=!!setup.manual?.includes(time.index);
  if(manual){
    const parked=Math.hypot(...g.flat)+retract;
    const f=setup.manual.includes(time.index-1)?1:smooth(time.transfer/.18);
    gauge+=(parked-gauge)*f;gaugeZ*=1-f;
  }
  // PC: zoom logarithmique du transfert vers la ligne du pli actif.
  const approach=advance?1:time.index?smooth((time.transfer-.70)/.30):smooth(p*g.lines.length/.2);
  const local=p*g.lines.length-time.index;
  const release=time.index===g.lines.length-1||feed(g,setup,time.index+1)?0:smooth((local-.81)/.19);
  const weight=approach*(1-release);
  const wide=Math.max(435,Math.hypot(...g.flat)/.84);
  const close=Math.max(405,width(line)/.78,wide/1.35);
  const size=wide*(Math.min(wide,close)/wide)**weight;
  const target={center:view.center.map((v,i)=>v+([station.x,0,Math.min(tip,3)][i]-v)*weight),dims:[size,0,0]};
  hardware(sheet.meshes,ref,d.v,stations,tip,gauge,angle*rad,xStop,spread,scan,gaugeZ,d.reversePunch);

  return {...bounds(sheet.meshes),target,stations,station,manual,...time,opening:seat?0:tip-d.t-current.bottom,tip,gauge,span,v:d.v,dieAngle:angle,
    seat,support:seat?{...seat,label:time.opening===0?"En appui sur les deux épaules du V":"Mise en appui du V"}:initialSupport(d,g,time.index),gaugeZ,advance:advance&&time.transfer<1};
}
// Intersection des triangles de peau et de chant avec les prismes du
// poinçon et de la matrice. Une simple tangence ne déclenche pas l'alerte.
function toolContacts(frame){
  const eps=.01,hits=[];
  const xyzPoint=(a,i)=>[a[i*3],a[i*3+1],a[i*3+2]];
  const distance=(p,n)=>p[0]*n[0]+p[1]*n[1]+p[2]*n[2]-n[3];
  function clip(poly,n){
    const out=[];
    let a=poly.at(-1),u=distance(a,n);
    for(const b of poly){
      const v=distance(b,n);
      if((u>=0)!==(v>=0)){
        const t=u/(u-v);out.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])]);
      }
      if(v>=0)out.push(b);
      a=b;u=v;
    }
    return out;
  }
  function prepareTool(m){
    const {xyz,indices,sectionCount:n}=m;
    const loaded=m.tool==='punch'&&frame.phase!=='Transfert'&&frame.phase!=='Approche';
    const cached=cellsByProfile.get(xyz);
    if(cached&&cached.loaded===loaded)return {...cached,m};
    const minX=xyz[0]+eps,maxX=xyz[3*n]-eps;
    const planes=[[1,0,0,minX],[-1,0,0,-maxX]];
    // Les diagonales du maillage du nez ne sont pas des faces de contact.
    // Même tolérance axiale que sur les flancs, uniquement en charge.
    if(loaded)
      planes.push([0,0,1,frame.tip+eps]);
    const cells=[];
    for(let i=0;i<3*m.capCount;i+=3){
      const ids=[indices[i],indices[i+1],indices[i+2]];
      const pts=ids.map(j=>xyzPoint(xyz,j));
      const sides=planes.slice();
      for(let j=0;j<3;j++){
        const a=pts[j],b=pts[(j+1)%3],c=pts[(j+2)%3];
        let y=a[2]-b[2],z=b[1]-a[1];
        const len=Math.hypot(y,z)||1;
        const sign=(y*(c[1]-a[1])+z*(c[2]-a[2])>0?1:-1)/len;
        y*=sign;z*=sign;
        const step=Math.abs(ids[j]-ids[(j+1)%3]);
        sides.push([0,y,z,y*a[1]+z*a[2]+(step===1||step===n-1?eps:0)]);
      }
      const ys=pts.map(p=>p[1]),zs=pts.map(p=>p[2]);
      cells.push({sides,y0:Math.min(...ys),y1:Math.max(...ys),z0:Math.min(...zs),z1:Math.max(...zs)});
    }
    const profile={loaded,minX,maxX,cells,y0:Math.min(...cells.map(c=>c.y0)),y1:Math.max(...cells.map(c=>c.y1)),
      z0:Math.min(...cells.map(c=>c.z0)),z1:Math.max(...cells.map(c=>c.z1))};
    cellsByProfile.set(xyz,profile);
    return {...profile,m};
  }
  const tools=frame.meshes.filter(m=>m.tool==='punch'||m.tool==='die').map(prepareTool);
  for(const sheet of frame.meshes){
    if(sheet.tool)continue;
    const {xyz:a,indices}=sheet;
    let x0=Infinity,x1=-Infinity,yMin=Infinity,yMax=-Infinity,zMin=Infinity,zMax=-Infinity;
    for(let i=0;i<a.length;i+=3){
      x0=Math.min(x0,a[i]);x1=Math.max(x1,a[i]);
      yMin=Math.min(yMin,a[i+1]);yMax=Math.max(yMax,a[i+1]);
      zMin=Math.min(zMin,a[i+2]);zMax=Math.max(zMax,a[i+2]);
    }
    const remaining=new Set(tools.filter(t=>x1>=t.minX&&x0<=t.maxX&&
      yMax>t.y0+eps&&yMin<t.y1-eps&&zMax>t.z0+eps&&zMin<t.z1-eps));
    for(let i=0;i<indices.length&&remaining.size;i+=3){
      const u=3*indices[i],v=3*indices[i+1],w=3*indices[i+2];
      const y0=Math.min(a[u+1],a[v+1],a[w+1]),y1=Math.max(a[u+1],a[v+1],a[w+1]);
      const z0=Math.min(a[u+2],a[v+2],a[w+2]),z1=Math.max(a[u+2],a[v+2],a[w+2]);
      for(const tool of remaining){
        if(y0>=tool.y1-eps||y1<=tool.y0+eps||z0>=tool.z1-eps||z1<=tool.z0+eps||
          Math.max(a[u],a[v],a[w])<tool.minX||Math.min(a[u],a[v],a[w])>tool.maxX)continue;
        let tri;
        for(const cell of tool.cells){
          if(y0>cell.y1||y1<cell.y0||z0>cell.z1||z1<cell.z0)continue;
          tri??=[xyzPoint(a,u/3),xyzPoint(a,v/3),xyzPoint(a,w/3)];
          let poly=tri;
          for(const plane of cell.sides){
            poly=clip(poly,plane);
            if(!poly.length)break;
          }
          if(poly.length){
            sheet.contact=tool.m.contact=true;
            hits.push({side:sheet.side,index:sheet.index,tool:tool.m.tool,point:poly[0]});
            remaining.delete(tool);break;
          }
        }
      }
    }
  }
  return hits;
}
function single(g){
  return layout(g,g.lines.length?[Math.max(...g.lines.map(width))]:[]);
}
// Recherche uniquement sur le transfert concerné. Le rendu rejoue le même trajet.
// Mémoire locale au travailleur. Même état plié, même pose et mêmes outils.
let job,tests=new Map(),attempt=0;
function report(phase,index,n){
  root.bendProgress?.({attempt,phase,index:index+1,n});
}
const stateKeys=new WeakMap();
function inspect(d,g,p,setup){
  const time=timing(g,p),i=time.index,transfer=time.transfer<1;
  const code=l=>l.side+'/'+l.index+(l.flip?'r':'');
  let keys=stateKeys.get(g);
  if(!keys)stateKeys.set(g,keys=[]);
  const before=keys[i]??=g.lines.slice(0,i).map(code).sort().join(',');
  const key=JSON.stringify([p,before,code(g.lines[i]),setup.stations,setup.byFold[i].x,
    transfer?[code(g.lines[i-1]),setup.byFold[i-1].x,setup.paths?.[i],setup.release?.[i-1]]:
      time.phase==='Remontée'?setup.release?.[i]:null]);
  if(!tests.has(key)){
    if(tests.size>=45000)tests.clear();
    tests.set(key,toolContacts(frame(d,g,p,setup,true)));
  }
  return tests.get(key);
}
function startJob(d){
  const signature=JSON.stringify(d);
  if(signature!==job){job=signature;tests.clear()}
}
function detour(d,g,setup,index){
  if(feed(g,setup,index))return false;
  const n=g.lines.length,space=Math.max(50,Math.min(150,Math.max(...g.flat)*.14));
  const heights=[20,space*.5,space*.25,space*.75,space*.9,space*.1,Math.min(space*.15,d.v*.4)];
  const turning=arcOf(g,g.lines[index])&&g.lines[index].flip!==g.lines[index-1].flip;
  const sample=k=>inspect(d,g,(index+.31*k/120)/n,setup).length;
  // Les deux extrémités sont indépendantes une fois la pièce hors des outils.
  if(sample(0)||sample(120))return false;
  const previous=setup.paths[index];
  const restore=()=>{if(previous)setup.paths[index]=previous;else delete setup.paths[index];return false};
  const path=setup.paths[index]={exit:20,entry:20};
  for(const key of ['exit','entry']){
    const sign=key==='exit'?1:-1,start=sign===1?0:120;
    const ok=(turning?[0,-26,-28,-24,28,-18,18,-8,8,-22,22,-30,30]:[0,8,-8,18,-18]).some(tilt=>{
      path[key+'Tilt']=tilt;
      const lifts=turning&&tilt===-26?[space*.96,...heights]:heights;
      return lifts.some(h=>{
        path[key]=h;
        if(turning&&[27,28,24,18,8,2].some(k=>sample(start+sign*k)))return false;
        for(let k=1;k<=38;k++)if(sample(start+sign*k))return false;
        if(turning){
          for(let k=1;k<38*8;k++)if(k%8&&sample(start+sign*k/8))return false;
          for(let j=1;j<30;j++){
            const t=j/96/.31;
            if((sign===1?t:1-t)<.32&&sample(t*120))return false;
          }
        }
        return true;
      });
    });
    if(!ok)return restore();
  }
  // La bascule change aussi l'encombrement au pivot. Rejouer tout le trajet.
  for(let k=1;k<120;k++)if(sample(k))return restore();
  return true;
}
// Retrait théorique symétrique sur les deux outils du poste concerné.
function shorten(setup,ends,margin){
  const stations=setup.stations.map(s=>{
    if(!ends.has(s))return {...s};
    const inset=Math.min(margin,s.span*.02);
    return {...s,span:s.span-2*inset,inset};
  });
  return {stations,byFold:setup.byFold.map(s=>stations[setup.stations.indexOf(s)]),trial:true,paths:{...setup.paths}};
}
function tryRelease(d,g,setup,index){
  if(feed(g,setup,index+1))return false;
  const n=g.lines.length,start=index ? .31 : 0;
  const clear=p=>!inspect(d,g,p,setup).length;
  const samples=Array.from({length:61},(_,i)=>(index+start+(1-start)*(.76+.24*i/60))/n);
  if(!clear(samples[0]))return false;
  setup.release??={};
  for(const height of [25,12,40])for(const angle of [-12,-18,-30,15,30])for(const shift of [10,0]){
    setup.release[index]={height,angle,shift};
    if(samples.every(clear))return true;
  }
  delete setup.release[index];
  return false;
}
// Le poste reste fixe. Seuls le milieu du pli et ses doigts se décalent.
// Un retour déjà formé impose le bout libre, deux retours exigent un autre essai.
function endPositions(d,g,first,inset){
  const done=new Set(),tool=first.stations[0];
  const byFold=g.lines.map(line=>{
    const axis=line.side>>1,other=axis?0:2;
    const low=done.has(other),high=done.has(other+1);
    if(!line.index)done.add(line.side);
    if(low===high||width(line)>=tool.span-.01)return tool;
    const dir=line.side%2?1:-1;
    const sx=dir*Math.sign(d.edges[line.side][0][1])*(axis?1:-1);
    const margin=line.index?0:Math.min(inset,width(line)*.02);
    const x=(low?-1:1)*sx*((tool.span-width(line))/2+margin);
    return {...tool,x,inset:margin};
  });
  return byFold.some(s=>s!==tool)?{stations:first.stations,byFold,atEnds:true}:null;
}
function reviewOrder(d){
  const g=geometry().calculate(d),n=g.lines.length,first=single(g);
  if(!n||first.error)return {setup:first,events:[]};
  const longest=first.stations[0].span;
  const shorter=[...new Set(g.lines.map(width))].filter(w=>w<longest-.01).sort((a,b)=>a-b);
  const candidates=[first,...shorter.reverse().map(w=>layout(g,[w,longest]))];
  if(shorter.length>1)candidates.push(layout(g));
  const edge=endPositions(d,g,first,Math.min(2,d.t));
  if(edge)candidates.splice(1,0,endPositions(d,g,first,0),edge);
  let best;
  while(candidates.length){
    const setup=candidates.shift();
    const ends=new Set();
    if(setup.error)continue;
    setup.paths??={};
    const events=[],seen=new Set(),attempted=new Set();
    const colliding=[];
    let count=0;
    // Un outil raccourci reste inclus dans le volume déjà contrôlé.
    // Ne rejouer que les positions en contact, à trajectoire identique.
    for(let i=0;i<=(setup.samples?setup.samples.length-1:n*96);i++){
      if(!setup.samples&&i%96===0&&i<n*96)report('Pli',i/96,n);
      const p=setup.samples?setup.samples[i]:i/(n*96),f=timing(g,p),hits=inspect(d,g,p,setup);
      if(!hits.length)continue;
      if(!setup.trial&&f.phase==='Transfert'&&!attempted.has(f.index)){
        attempted.add(f.index);
        if(detour(d,g,setup,f.index)){
          // Reprendre dès le départ pour contrôler aussi les positions de lecture.
          i=f.index*96;
          continue;
        }
      }
      colliding.push(p);count++;
      for(const {tool,point} of hits){
        if(!setup.trial&&!setup.atEnds)for(const station of setup.stations){
          if(Math.abs(Math.abs(point[0]-station.x)-station.span/2)<4)ends.add(station);
        }
        const key=[f.index,f.phase,tool].join('/');
        if(seen.has(key))continue;
        seen.add(key);
        events.push({p,index:f.index,phase:f.phase,tool});
      }
      if(setup.trial&&best&&events.length>best.events.length)break;
    }
    delete setup.samples;
    if(ends.size)candidates.unshift(...[1,2,3].map(mm=>({...shorten(setup,ends,mm),samples:colliding})));
    if(events.every(e=>e.phase==='Remontée')){
      const checked=finishReview(d,g,{setup,events,count});
      if(!checked.events.length)return checked;
      if(!best||checked.events.length<best.events.length)best=checked;
      continue;
    }
    if(!best||events.length<best.events.length||
       (events.length===best.events.length&&count<best.count))best={setup,events,count};
  }
  return finishReview(d,g,best);
}
function finishReview(d,g,best){
  const n=g.lines.length;
  // Un changement de pose impose de revérifier la sortie et le transfert suivant.
  for(const event of best.events.slice()){
    const {index,phase}=event;
    if(phase!=='Remontée'||best.setup.release?.[index])continue;
    const trial={...best.setup,paths:{...best.setup.paths},release:{...best.setup.release}};
    if(!tryRelease(d,g,trial,index))continue;
    const next=index+1;
    const remaining=best.events.filter(e=>!(e.index===index&&e.phase==='Remontée'));
    if(next<n){
      const conflict=()=>Array.from({length:119},(_,i)=>(next+.31*(i+1)/120)/n)
        .some(p=>inspect(d,g,p,trial).length);
      if(conflict()&&!detour(d,g,trial,next))continue;
    }
    best.setup=trial;
    best.events=remaining.filter(e=>!(e.index===next&&e.phase==='Transfert'));
  }
  // Le pivot peut traverser une extrémité entre deux images de lecture.
  for(let index=1;index<n;index++){
    report('Transfert',index,n);
    if(best.events.some(e=>e.index===index&&e.phase==='Transfert'))continue;
    const samples=arcOf(g,g.lines[index])&&g.lines[index-1].flip!==g.lines[index].flip?960:120;
    for(let k=1;k<samples;k++){
      const p=(index+.31*k/samples)/n;
      const hits=inspect(d,g,p,best.setup);
      if(!hits.length)continue;
      if(!detour(d,g,best.setup,index))best.events.push({p,index,phase:'Transfert',tool:hits[0].tool});
      break;
    }
  }
  best.events.sort((a,b)=>a.p-b.p);
  return best;
}
// Les ordres valides entrelacent les ailes sans inverser leurs plis.
function* sequences(g){
  const groups=Array.from({length:4},()=>[]);
  const sequences=new Map(geometry().passGroups(g).map(({start,end})=>[start,end]));
  for(let i=0;i<g.lines.length;i++){
    const end=sequences.get(i)??i;
    groups[g.lines[i].side].push(Array.from({length:end-i+1},(_,j)=>i+j));
    i=end;
  }
  const next=[0,0,0,0],order=[];
  function* visit(){
    if(order.length===g.lines.length){yield order.slice();return}
    for(let s=0;s<4;s++){
      if(next[s]===groups[s].length)continue;
      const block=groups[s][next[s]++];order.push(...block);
      yield* visit();
      order.length-=block.length;next[s]--;
    }
  }
  yield* visit();
}
function reviewSequence(d,order){
  startJob(d);
  const sheet={...d,simOrder:order};
  for(let k=0;k<=order.length*24;k++){
    if(k%24===0&&k<order.length*24)report('Pans',k/24,order.length);
    if(geometry().contacts(sheet,k/(order.length*24)).length)return null;
  }
  const result=reviewOrder(sheet);
  result.setup.order=order;
  result.setup.manual=manualPasses(geometry().calculate(d),order);
  return result;
}
// Deux demi-angles encadrent une suite de passes égales.
function manualPasses(g,order){
  const manual=[];
  for(const {start,end} of geometry().passGroups(g)){
    const steps=order.map((id,i)=>({id,i})).filter(s=>s.id>=start&&s.id<=end);
    let flips=0,sign=0;
    for(let k=1;k<steps.length;k++){
      const delta=Math.sign(steps[k].id-steps[k-1].id);
      if(sign&&delta!==sign)flips++;
      if(flips>=2||(flips===1&&delta===sign&&Math.abs(steps[k].id-steps[k-1].id)>1))manual.push(steps[k].i);
      sign=delta;
    }
  }
  return manual;
}
function splitCroquage(g,offset=0,reverse=false,onlyU=false,alternate=false){
  const ids=g.lines.map((_,i)=>i);
  const groups=geometry().passGroups(g);
  for(const {start:i,end:j} of groups){
    if(onlyU&&Math.abs(g.lines.slice(i,j+1).reduce((a,l)=>a+l.turn,0))<179.999)continue;
    const count=j-i+1;
    // Hypothèse de recherche : environ 20 mm par demi-arc, selon le pas développé.
    const pitch=Math.abs(g.lines[j].at-g.lines[i].at)/(count-1);
    const perSide=offset==='pitch'?Math.max(1,Math.round(20/pitch)):Math.abs(offset);
    const reserve=alternate?Math.min(count-4,2*perSide+count%2):0;
    const k=alternate?Math.floor((count-reserve)/2):Math.max(2,Math.min(count-2,Math.floor(count/2)+offset));
    const section=ids.slice(i,j+1);
    if(reverse)section.reverse();
    if(alternate&&reserve>=2){
      const passes=section.slice(0,k).concat(section.slice(k+reserve).reverse());
      for(let lo=k,hi=k+reserve-1;lo<=hi;lo++,hi--){
        passes.push(section[lo]);
        if(lo!==hi)passes.push(section[hi]);
      }
      ids.splice(i,count,...passes);
    }else ids.splice(i,count,...section.slice(0,k),...section.slice(k).reverse());
  }
  return groups.length?ids:null;
}
// Contrôle prioritaire des reprises. Les autres postes gardent leur recherche complète.
function checkTurns(d,order){
  const sheet={...d,simOrder:order},g=geometry().calculate(sheet),setup=single(g),n=order.length;
  if(setup.error||g.lines.some(l=>Math.abs(width(l)-width(g.lines[0]))>.01))return true;
  setup.paths={};
  for(let i=1;i<n;i++){
    const l=g.lines[i],previous=g.lines[i-1];
    if(!arcOf(g,l)||arcOf(g,previous)!==arcOf(g,l)||!!l.flip===!!previous.flip)continue;
    report('Reprise',i,n);
    for(const k of [24*120/(96*.31),30,90,20,100,10,110,40,80,60,...Array.from({length:119},(_,i)=>i+1)]){
      if(!inspect(sheet,g,(i+.31*k/120)/n,setup).length)continue;
      if(!detour(sheet,g,setup,i))return false;
      break;
    }
  }
  return true;
}
function review(d){
  attempt=0;
  startJob(d);
  const g=geometry().calculate(d),ids=g.lines.map((_,i)=>i);
  // Déplacer une aile entière pour préserver l'ordre libre-vers-fond de ses retours.
  const sides=[...new Set(g.lines.map(l=>l.side))];
  const orders=[ids],split=splitCroquage(g);
  if(split&&d.passMode==='split'){
    const sheet={...d,simOrder:split},r=reviewOrder(sheet);
    r.setup.order=split;
    return r;
  }
  if(split&&d.passMode==='straight')return reviewOrder(d);
  if(split&&splitCroquage(g,0,false,true).some((v,i)=>v!==i)){
    // Vérifier les deux sens et les reprises voisines en privilégiant la fermeture centrale.
    let best;
    const tried=[ids];
    // Les deux fronts avancent vers le centre. Un seul retournement constitue
    // le minimum pour deux quarts. N’élargir la zone alternée qu’en cas de conflit.
    const arcs=geometry().passGroups(g).filter(a=>Math.abs(g.lines.slice(a.start,a.end+1).reduce((s,l)=>s+l.turn,0))>=179.999);
    const reach=Math.max(...arcs.map(a=>{
      const pitch=Math.abs(g.lines[a.end].at-g.lines[a.start].at)/(a.end-a.start);
      return Math.min(Math.floor((a.end-a.start+1)/2)-2,Math.max(1,Math.round(20/pitch)));
    }));
    const variants=[[0,false]];
    if(arcs.every(a=>(a.end-a.start+1)%2))variants.push([1,false]);
    for(let k=1;k<=reach;k++)variants.push([-k,true]);
    for(const [offset,alternate] of variants)for(const reverse of [false,true]){
      const order=splitCroquage(g,offset,reverse,true,alternate);
      if(tried.some(o=>o.join()===order.join()))continue;
      tried.push(order);attempt++;
      if(!checkTurns(d,order))continue;
      const result=reviewSequence(d,order);
      if(!result)continue;
      if(result.setup.error)return result;
      if(!best||result.events.length<best.events.length){
        const arc=arcs[0];
        const passes=order.filter(i=>i>=arc.start&&i<=arc.end);
        let angle=0;
        for(let i=0;i<passes.length;i++){
          if(i&&Math.abs(passes[i]-passes[i-1])!==1)break;
          angle+=Math.abs(g.lines[passes[i]].turn);
        }
        best={...result,turnover:true,turnAngle:angle};
      }
      if(!best.events.length)return {...best,tried};
    }
    if(!best){
      // Si aucune reprise n’est libre, documenter au moins le premier conflit sur la séquence centrale.
      const fallback=reviewSequence(d,tried[1]);
      if(fallback)best={...fallback,turnover:true};
    }
    return best?{...best,tried}:{error:'Aucune reprise sans contact entre les pans du U'};
  }
  for(const side of sides.slice(1)){
    if(d.edges[side].length!==1||!sides.some(s=>(s>>1)!==(side>>1)&&d.edges[s].length>1))continue;
    orders.push([...ids.filter(i=>g.lines[i].side===side),...ids.filter(i=>g.lines[i].side!==side)]);
  }
  // Essayer en priorité le grand pli isolé opposé à des retours rentrants.
  const preferred=orders.findIndex(order=>order!==ids&&
    width(g.lines[order[0]])===Math.max(...g.lines.map(width))&&
    sides.some(side=>(side>>1)!==(g.lines[order[0]].side>>1)&&
      d.edges[side].length>1&&d.edges[side][0][1]*g.lines[order[0]].turn<0));
  if(preferred>0)orders.unshift(...orders.splice(preferred,1));
  let best;
  for(const order of orders){
    const sheet=order===ids?d:{...d,simOrder:order};
    const result=reviewOrder(sheet);
    if(result.setup.error)return result;
    if(order!==ids){
      // Une variante ne doit pas introduire de croisement entre les ailes.
      let intersect=false;
      for(let k=0;k<=ids.length*24&&!intersect;k++)intersect=geometry().contacts(sheet,k/(ids.length*24)).length>0;
      if(intersect)continue;
      result.setup.order=order;
    }
    if(!best||result.events.length<best.events.length)best=result;
    if(!best.events.length)break;
  }
  best.tried=orders;
  return best;
}
root.BendPress={dieProfile,splitCroquage,sequences,reviewSequence,single,review,frame,timing,layout,machine,toolChoice,toolContacts};
if(typeof module!=='undefined')module.exports=root.BendPress;
})(globalThis);

