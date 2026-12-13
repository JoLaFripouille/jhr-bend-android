// Géométrie locale en mm. Les axes et les signes suivent BlankDesign.
(function(root) {
'use strict';
const rad=Math.PI/180, N=32, eps=1e-6;
const ratio={'Acier S235JRG2':.16,'Acier S355J2G3':.19,'Inox 304':.21,
  'Aluminium':.14,'Aluminium 5083 H111':.14,'Aluminium 5754 H111':.13};
const clipping=()=>root.polygonClipping || require('polygon-clipping');
const pair=(axis,u,v)=>axis?[v,u]:[u,v];
const sign=s=>s%2?1:-1;
const snap=x=>Math.round(x*1e6)/1e6;
const roundRing=ring=>ring.map(pt=>pt.map(snap));
const positive=v=>Number.isFinite(v)&&v>0;
const rectangle=(x,y,u,v)=>[[x,y],[u,y],[u,v],[x,v]];
function circle(x,y,r){
  return Array.from({length:96},(_,i)=>[x+r*Math.cos(i*Math.PI/48),y+r*Math.sin(i*Math.PI/48)]);
}
function outline(c){
  if(!Array.isArray(c)||!c.slice(1).every(Number.isFinite))throw Error('Découpe invalide.');
  const [kind,x,y,r,v]=c;
  if(kind==='circle'&&positive(r)&&[4,6].includes(c.length))return circle(x,y,r);
  if(kind==='rect'&&x!==r&&y!==v&&[5,7].includes(c.length))return rectangle(x,y,r,v);
  throw Error('Vérifier le type et les cotes de découpe.');
}
function profile(items,r,t){
  const parts=items.map(([length,turn])=>{
    if(!positive(length)||!Number.isFinite(turn)||!turn||Math.abs(turn)>=180)throw Error('Cote ou angle de pli invalide.');
    const angle=Math.abs(turn)*rad;
    const back=(r+t)*Math.tan(Math.min(angle,Math.PI/2)/2);
    return {turn,length,angle,back,arc:angle*(r+.44*t)};
  });
  parts.forEach((f,i)=>{
    f.straight=f.length-f.back-(parts[i+1]?.back||0);
    if(f.straight<.001)throw Error('Pan trop court pour les rayons de pliage.');
  });
  return parts;
}
// Chaque station suit la fibre médiane, entre deux points de tangence.
function branch(parts,r,t,step){
  let x=0,z=0,a=0;
  const nodes=[{x,z,a}];
  for(const f of parts){
    const progress=Math.min(1,Math.max(0,step-f.order));
    const da=f.turn*rad*progress;
    const arc=f.arc+(f.angle*(r+t/2)-f.arc)*progress;
    for(let i=1;i<=N;i++){
      const u=i/N,h=da*u/2,s=arc*u*(h?Math.sin(h)/h:1);
      nodes.push({x:x+s*Math.cos(a+h),z:z+s*Math.sin(a+h),a:a+h*2});
    }
    const last=nodes[nodes.length-1];
    a+=da;
    x=last.x+Math.cos(a)*f.straight;
    z=last.z+Math.sin(a)*f.straight;
    nodes.push({x,z,a});
  }
  return nodes;
}
function section(parts,h,direction){
  let a=0,x=h+(parts[0]?.back||0),z=0;
  const p=[[direction*x,z]];
  for(const f of parts){
    a+=f.turn*rad;
    x+=Math.cos(a)*f.length; z+=Math.sin(a)*f.length;
    p.push([direction*x,z]);
  }
  return p;
}
function margins(d,side,neighbor,parts,nodes,t,gap){
  const k=neighbor%2,opposite=parts[neighbor],own=parts[side];
  const offsets=nodes[side].map(()=>0);
  if(opposite.length&&own.length){
    const points=nodes[side],adj=nodes[neighbor];
    const edge=pt=>pt.x-Math.abs(Math.sin(pt.a))*t/2;
    const ext=Math.min(edge(points[N]),own[0].arc*.999)-gap/Math.SQRT2;
    const turn=own[0].turn, s=Math.sign(turn);
    const top=adj.reduce((z,p)=>Math.max(z,p.z*s+Math.abs(Math.cos(p.a))*t/2),-Infinity);
    const low=points.slice(N+1).reduce((z,p)=>Math.min(z,p.z*s-Math.abs(Math.cos(p.a))*t/2),Infinity);
    const clear=turn*opposite[0].turn<0&&low>top+gap;
    const square=own.length===2&&Math.abs(turn)===90&&own[1].turn===turn&&opposite[0].turn===turn&&
      (opposite.length===1||(opposite.length===2&&opposite[1].turn===-turn));
    const inset=low>top+gap?ext:Math.min(ext,edge(adj[N])-gap);
    for(let i=1;i<offsets.length;i++){
      offsets[i]=i<=N?ext*i/N:clear?ext:square?ext+(inset-ext)*Math.min(1,(i-N-1)/2):
        Math.min(ext,edge(points[i])-gap/Math.SQRT2);
    }
  }
  for(let i=1;i<offsets.length;i++){
    const j=Math.floor((i-1)/(N+1));
    offsets[i]+=(d.trims?.[side+'/'+j+'/'+k]??0)-(d.trims?.['root/'+neighbor]??0);
    if(!Number.isFinite(offsets[i]))throw Error('Décalage invalide.');
  }
  return offsets;
}
function reliefs(d,half){
  const {relief='none',size=3,depth=5}=d.corners||{};
  if(relief==='none')return [];
  if(!['slot','round'].includes(relief)||!positive(size)||(relief==='slot'&&!positive(depth)))throw Error('Dégagement invalide.');
  const shapes=[];
  for(const i of [0,1]) for(const j of [2,3]){
    if(!d.edges[i].length||!d.edges[j].length)continue;
    const x=sign(i)*half[i],y=sign(j)*half[j];
    const path=relief==='round'?circle(x,y,size/2):
      [[0,size/2],[depth,size*.05],[depth,-size*.05],[0,-size/2],[-size/2,0]]
        .map(([u,v])=>[x+(-sign(i)*u+sign(j)*v)/Math.SQRT2,y+(-sign(j)*u-sign(i)*v)/Math.SQRT2]);
    shapes.push([roundRing(path)]);
  }
  return shapes;
}
function prepare(d){
  const {t,v,base,edges}=d;
  if(!positive(t)||!positive(v)||!Array.isArray(base)||base.length!==2||!base.every(positive)||
     !Array.isArray(edges)||edges.length!==4||!edges.every(Array.isArray))throw Error('Dimensions de tôle invalides.');
  const nose=(root.BendTools||require('./tools.js')).punches[d.punchRef]?.radius||1;
  const radius=Math.max(nose,Math.round(v*(ratio[d.material]||.16)*1e4)/1e4);
  const gap=d.corners?.gap??1;
  if(!Number.isFinite(gap)||gap<0)throw Error('Jeu négatif ou invalide.');
  const parts=edges.map(items=>profile(items,radius,t));
  const half=parts.map((p,s)=>base[s>>1]/2-(p[0]?.back||0));
  if(half[0]+half[1]<.001||half[2]+half[3]<.001)throw Error('Fond trop court pour les rayons.');
  const order=[];
  parts.forEach((arr,side)=>{
    for(let index=arr.length-1;index>=0;index--){
      arr[index].order=order.length;
      order.push({side,index,turn:arr[index].turn,length:arr[index].length});
    }
  });
  // Ordre temporaire propre à la simulation, indices des plis du dessin.
  if(Array.isArray(d.simOrder)){
    const original=order.slice();
    if(d.simOrder.length!==order.length||new Set(d.simOrder).size!==order.length||
      d.simOrder.some(i=>!Number.isInteger(i)||!original[i]))throw Error('Ordre de simulation invalide');
    d.simOrder.forEach((source,i)=>{
      const f=order[i]=original[source];
      parts[f.side][f.index].order=i;
    });
  }
  // Une passe après retournement peut avoir des plis déjà formés côté fond.
  // Son repère suit la tangente réelle au départ de son arc.
  if(d.simOrder)for(const chain of parts){
    const sequence=chain.map((f,i)=>i).sort((a,b)=>chain[a].order-chain[b].order);
    sequence.forEach((i,k)=>{
      const f=chain[i],line=order[f.order];
      if(sequence[k+1]===i+1||sequence[k-1]===i-1||
         (sequence[k-2]===i-1&&sequence[k-1]>i))line.flip=true;
      if(chain.slice(0,i).some(p=>p.order<f.order)){
        const start=branch(chain.slice(0,i),radius,t,f.order).at(-1);
        line.origin=[half[line.side]+start.x,start.z,start.a];
      }
    });
  }
  const pose=progress=>parts.map(p=>branch(p,radius,t,progress*order.length));
  const folded=pose(1),flat=pose(0);
  const panels=[{side:-1,index:-1,ring:roundRing(rectangle(-half[0],-half[2],half[1],half[3]))}];
  const strips=[];
  for(let side=0;side<4;side++){
    const axis=side>>1,other=(1-axis)*2;
    const lo=margins(d,side,other,parts,folded,t,gap);
    const hi=margins(d,side,other+1,parts,folded,t,gap);
    function ends(i){
      const x=sign(side)*(half[side]+flat[side][i].x);
      const left=-half[other]-lo[i],right=half[other+1]+hi[i];
      if(right-left<.001)throw Error('Jeu ou décalage trop grand pour cette aile.');
      return [pair(axis,x,left),pair(axis,x,right)];
    }
    for(let i=1;i<flat[side].length;i++){
      const index=Math.floor((i-1)/(N+1)),f=parts[side][index];
      const ring=roundRing([...ends(i-1),...ends(i).reverse()]);
      if(i%(N+1)===N/2)order[f.order].at=ring[2][axis];
      const strip={side,index,axis,i,ring};
      if(i%(N+1)===0)panels.push(strip);
      else strips.push(strip);
    }
  }
  const sections=[0,2].map(i=>[...section(parts[i],half[i],-1).reverse(),...section(parts[i+1],half[i+1],1)]);
  return {d,parts,order,half,folded,flat,pose,panels,strips,radius,sections};
}

// Projection suivant Z sur la face choisie. Les pans verticaux ont une
// projection nulle et ne peuvent pas servir de référence de perçage en XY.
function projected(g,p,ring){
  if(p.side<0)return roundRing(ring);
  const a=g.folded[p.side][p.i-1],axis=p.axis,dir=sign(p.side);
  const cosine=Math.cos(a.a);
  if(Math.abs(cosine)<eps)return null;
  const start=g.flat[p.side][p.i-1].x;
  return roundRing(ring.map(q=>pair(axis,dir*(g.half[p.side]+start+
    (q[axis]*dir-g.half[p.side]-a.x)/cosine),q[1-axis])));
}
function overlaps(ring,other){
  for(let i=0;i<2;i++){
    const v=ring.map(q=>q[i]),w=other.map(q=>q[i]);
    if(Math.max(...v)<=Math.min(...w)||Math.max(...w)<=Math.min(...v))return false;
  }
  return true;
}
function hits(g,cut,ignoreTarget){
  const ring=outline(cut),found=[];
  const selected=!ignoreTarget&&cut.length>(cut[0]==='circle'?4:5);
  for(const p of g.panels){
    if(selected&&(cut[cut.length-2]!==p.side||cut[cut.length-1]!==p.index))continue;
    const projectedCut=projected(g,p,ring);
    if(projectedCut&&overlaps(p.ring,projectedCut)&&clipping().intersection([p.ring],[projectedCut]).length)
      found.push({panel:p,shape:[projectedCut]});
  }
  return found;
}
function targets(d,cut){
  return hits(prepare(d),cut,true).map(h=>[h.panel.side,h.panel.index]);
}
function bendLine(f,rings){
  const axis=f.side>>1,at=f.at;
  const crossings=[];
  for(const ring of rings){
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length];
      if((a[axis]>at)===(b[axis]>at))continue;
      crossings.push(a[1-axis]+(at-a[axis])*(b[1-axis]-a[1-axis])/(b[axis]-a[axis]));
    }
  }
  crossings.sort((a,b)=>a-b);
  const segments=[];
  for(let i=0;i+1<crossings.length;i+=2)
    if(crossings[i+1]-crossings[i]>eps)segments.push([pair(axis,at,crossings[i]),pair(axis,at,crossings[i+1])]);
  if(!segments.length)throw Error('Une découpe supprime le pli.');
  return {...f,a:segments[0][0],b:segments[segments.length-1][1],segments};
}
function compile(d){
  const g=prepare(d);
  const pc=clipping();
  const warnings=['Rayon et développé estimés · K 0,44 · sans abaque machine'];
  let approximateCuts=false;
  for(const cut of d.cuts||[]){
    const match=hits(g,cut,false);
    if(!match.length){
      approximateCuts=true;
      warnings.push('Découpe hors des faces planes accessibles.');
    }
    for(const {panel:p,shape} of match){
      (p.holes ||= []).push(shape);
      if(p.side>=0&&Math.abs(Math.sin(g.folded[p.side][p.i].a))>eps){
        approximateCuts=true;
        warnings.push('Découpe sur pan incliné projetée sur la fibre médiane.');
      }
      const axisHit=g.strips.some(s=>s.side===p.side&&overlaps(s.ring,shape[0]));
      if(axisHit||p.side<0&&g.strips.some(s=>overlaps(s.ring,shape[0]))){
        approximateCuts=true;
        warnings.push('Découpe au voisinage d’un pli limitée à la face plane.');
      }
    }
  }
  const relief=reliefs(d,g.half);
  const pieces=[...g.panels,...g.strips],all=[];
  for(const p of pieces){
    const cuts=[...(p.holes||[]),...relief.filter(c=>overlaps(c[0],p.ring))];
    p.polys=cuts.length?pc.difference([p.ring],...cuts):[[p.ring]];
    for(const poly of p.polys)all.push(poly);
  }
  if(!all.length)throw Error('La découpe supprime la pièce.');
  let result;
  try{result=pc.union(...all);}
  catch(err){
    // Reliefs shared by many bend strips can create coincident fragments.
    // Recombine the original panels with their own cuts, then relieve once.
    if(!relief.length)throw err;
    const panels=pieces.flatMap(p=>p.holes?.length?pc.difference([p.ring],...p.holes):[[p.ring]]);
    result=pc.difference(pc.union(...panels),...relief);
  }
  if(result.length!==1)throw Error('Le développé comporte plusieurs parties disjointes.');
  const rings=result[0].map(ring=>ring.slice(0,-1));
  const [contour,...holes]=rings;
  const bounds=[0,1].map(i=>contour.reduce(([lo,hi],p)=>[Math.min(lo,p[i]),Math.max(hi,p[i])],[Infinity,-Infinity]));
  const lines=g.order.map(f=>bendLine(f,rings));
  const flat=bounds.map(([lo,hi])=>hi-lo);
  g.output={flat,radius:g.radius,lines,contour,holes,bounds,sections:g.sections,
    warnings:[...new Set(warnings)],approximateCuts};
  g.pieces=pieces;
  return g;
}
let last,signature;
function cached(d){
  const key=JSON.stringify(d);
  if(!last||key!==signature){
    last=compile(d); signature=key;
  }
  return last;
}
function calculate(d){return cached(d).output;}

// Remplace le raccord du pan par des plis ordinaires. Les centres des
// petits congés sont sur le cercle de rayon R - r. La corde entre deux
// centres donne la longueur droite réelle entre leurs tangences.
function passCount(d,radius,turn,pitch=d.t){
  const r=calculate(d).radius,a=Math.abs(turn)*rad;
  if(!positive(pitch)||!positive(radius)||!positive(a)||a>Math.PI||radius<=r)
    throw Error('Vérifier le rayon, la rotation et le pas.');
  // Pas développé entre axes, en tenant compte des deux demi-angles aux extrémités.
  const length=(radius+.44*d.t)*a;
  const estimate=Math.max(2,Math.floor(length/pitch));
  const gap=m=>2*(radius-r)*Math.sin(a/(2*m))+(r+.44*d.t)*a/m*(1-.5/m);
  const candidates=[Math.max(2,estimate-1),estimate,estimate+1];
  return 1+candidates.sort((u,v)=>Math.abs(gap(u)-pitch)-Math.abs(gap(v)-pitch))[0];
}
function passGroups(g){
  const groups=[];
  for(let i=0;i<g.lines.length-2;i++){
    const first=g.lines[i],equal=(j,m)=>g.lines[j]?.side===first.side&&Math.abs(g.lines[j].turn-m*first.turn)<1e-6;
    let j=i+1;
    while(equal(j,2))j++;
    if(j<i+2||!equal(j,1))continue;
    const steps=g.lines.slice(i,j+1);
    // Des angles semblables avec des espacements irréguliers restent des plis indépendants.
    const spacing=steps.slice(1).map((f,n)=>Math.abs(f.at-steps[n].at));
    if(spacing.length>2&&Math.max(...spacing.slice(1,-1))-Math.min(...spacing.slice(1,-1))>.001)continue;
    if(Math.abs(spacing[0]-spacing.at(-1))>.001)continue;
    // Chaque écart imprimé est une différence de positions arrondies :
    // les écarts cumulés retombent exactement sur la dernière position au millième.
    let angle=0,previous=0;
    const measures=steps.map(f=>{
      const pos=Math.round(Math.abs(first.at-f.at)*1000);
      const turn=Math.round(angle+Math.abs(f.turn)*1000)-Math.round(angle);
      angle+=Math.abs(f.turn)*1000;
      const pitch=(pos-previous)/1000;previous=pos;
      return {pitch,angle:180-turn/1000};
    });
    groups.push({start:i,end:j,measures});i=j;
  }
  return groups;
}
function croquage(d,side,index,radius,turn,count=passCount(d,radius,turn),straights=null){
  const selected=d.edges[side]?.[index],r=calculate(d).radius;
  if(!selected&&(!straights||d.edges[side]?.length!==index))throw Error('Sélectionnez un pan.');
  if(straights&&(!positive(straights.before)||!positive(straights.after)))throw Error('Longueurs droites positives requises.');
  if(!positive(radius)||radius<=r)throw Error('Rayon intérieur supérieur à '+String(r).replace('.',',')+' mm requis.');
  if(!Number.isFinite(turn)||!turn||Math.abs(turn)>180||(!straights&&Math.abs(turn)===180))throw Error('Pour un U, renseignez les deux droits.');
  if(!Number.isSafeInteger(count)||count<3)throw Error('Saisissez au moins trois plis entiers.');
  const sweep=Math.abs(turn)*rad,step=turn/(count-1);
  const chord=2*(radius-r)*Math.sin(Math.abs(step)*rad/2);
  if(chord<.001)throw Error('Plis trop rapprochés pour la précision du dessin.');
  // Ne pas allouer une géométrie démesurée à la suite d’une faute de frappe.
  if(count>128)throw Error('Essai mobile limité à 128 plis par croquage.');
  const back=a=>(r+d.t)*Math.tan(Math.min(Math.abs(a),90)*rad/2);
  const next=JSON.parse(JSON.stringify(d)),items=next.edges[side];
  const remove=straights?.replace??(selected?1:0);
  if(!Number.isInteger(remove)||remove<0||index+remove>items.length)throw Error('Séquence invalide.');
  const axis=side>>1,delta=count-remove;
  const previous=index?items[index-1]:next.edges[side^1][0];
  const prior=index?items[index-1][0]:next.base[axis];
  // Longueurs de tangente à tangente. Aucune intersection virtuelle des
  // deux droits n'est requise, même lorsqu'ils sont parallèles à 180°.
  const inset=straights?prior-straights.before-back(step/2)-back(previous?.[1]||0):
    back(turn)+(radius-r)*Math.tan(sweep/2)-back(step/2);
  const last=straights?straights.after+back(step/2)+back(items[index+remove]?.[1]||0):selected[0]-inset;
  if(index)items[index-1][0]-=inset;
  else next.base[axis]-=inset;
  if(next.base[axis]<=0||(index&&items[index-1][0]<=0)||last<=0)
    throw Error('Rayon trop grand pour les pans voisins.');
  const turns=Array.from({length:count},(_,i)=>i===0||i===count-1?step/2:step);
  items.splice(index,remove,...turns.map((angle,i)=>[
    i===count-1?last:back(angle)+chord+back(turns[i+1]),angle]));
  delete next.simOrder;
  const remap=(s,i)=>s!==side||i<index?i:i>=index+remove?i+delta:
    index+(remove===1?count-1:Math.round((i-index)*(count-1)/(remove-1)));
  for(const cut of next.cuts||[]){
    if(cut.length>5)cut[cut.length-1]=remap(cut.at(-2),cut.at(-1));
    // Quand le fond se raccourcit, son origine change. Conserver les
    // perçages par rapport au bord opposé, y compris les rectangles.
    if(!index){
      cut[1+axis]+=sign(side)*inset/2;
      if(cut[0]==='rect')cut[3+axis]+=sign(side)*inset/2;
    }
  }
  if(next.projections)next.projections=next.projections.map(([s,i,...p])=>[s,remap(s,i),...p]);
  if(next.trims){
    const trims={};
    for(const [key,value] of Object.entries(next.trims)){
      const [s,i,end]=key.split('/').map(Number);
      if(s!==side||i<index)trims[key]=value;
      else if(i>=index+remove)trims[[s,i+delta,end].join('/')]=value;
      else for(let j=0;j<count;j++){
        if(Math.round(j*(remove-1)/(count-1))===i-index)trims[[s,index+j,end].join('/')]=value;
      }
    }
    next.trims=trims;
  }
  const before=calculate(d),after=calculate(next);
  if(after.holes.length!==before.holes.length||after.approximateCuts&&!before.approximateCuts)
    throw Error('Le croquage empiète sur une découpe. Vérifiez le rayon et les découpes.');
  return next;
}

// Les coordonnées développées et la triangulation sont constantes pendant
// l'animation. Ne recalculer que les stations mobiles et les positions 3D.
function triangles(g){
  const THREE=root.THREE||require('three');
  const chunks=new Map(),edges=new Map();
  function key(p){return snap(p[0])+','+snap(p[1]);}
  for(const p of g.pieces){
    const id=p.side+'/'+p.index;
    if(!chunks.has(id))chunks.set(id,{side:p.side,index:p.index,vertices:[],indices:[]});
    const chunk=chunks.get(id);
    for(const poly of p.polys){
      const rings=poly.map((r,j)=>{
        const pts=key(r[0])===key(r[r.length-1])?r.slice(0,-1):r;
        const vectors=pts.map(([x,y])=>new THREE.Vector2(x,y));
        return THREE.ShapeUtils.isClockWise(vectors)===(j===0)?vectors.reverse():vectors;
      });
      const tris=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1));
      const n=chunk.vertices.length;
      for(const [a,b,c] of tris)chunk.indices.push(n+a*2,n+b*2,n+c*2,n+a*2+1,n+c*2+1,n+b*2+1);
      if(p.side<0||p.i%(N+1)===0)chunk.panelEnd=chunk.indices.length;
      for(const r of rings){
        const m=chunk.vertices.length;
        for(let i=0;i<r.length;i++){
          const a=r[i].toArray(),b=r[(i+1)%r.length].toArray();
          const t=p.side<0?0:(a[p.axis]-p.ring[0][p.axis])/(p.ring[2][p.axis]-p.ring[0][p.axis]);
          for(const skin of [1,-1])chunk.vertices.push({p,a,t,skin});
          const edge=[key(a),key(b)].sort().join(':');
          if(edges.has(edge))edges.delete(edge);
          else edges.set(edge,[chunk,m+2*i,m+2*((i+1)%r.length)]);
        }
      }
    }
  }
  for(const [chunk,a,b] of edges.values())chunk.indices.push(a,a+1,b,b,a+1,b+1);
  return [...chunks.values()].map(c=>({...c,indices:new Uint32Array(c.indices)}));
}
function mesh(d,progress=1,panelsOnly=false){
  if(!Number.isFinite(progress)||progress<0||progress>1)throw Error('Position de pliage invalide.');
  const g=cached(d),pose=g.pose(progress);
  const chunks=g.chunks||(g.chunks=triangles(g));
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let total=0;
  const meshes=chunks.map(({side,index,indices,vertices,panelEnd=0})=>{
    // Les tests entre pans ne lisent que les triangles des droits.
    let count=vertices.length;
    if(panelsOnly){
      count=0;
      for(let j=0;j<panelEnd;j++)count=Math.max(count,indices[j]+1);
    }
    const xyz=new Float32Array(count*3);
    const dir=sign(side);
    let at=0;
    for(let vi=0;vi<count;vi++){
      const {p,a,t,skin}=vertices[vi];
      const offset=skin*d.t/2;
      let x=a[0],y=a[1],z=offset;
      if(side>=0){
        const start=pose[side][p.i-1],end=pose[side][p.i];
        const angle=start.a+t*(end.a-start.a);
        const u=dir*(g.half[side]+start.x+t*(end.x-start.x)-offset*Math.sin(angle));
        if(p.axis)y=u;else x=u;
        z=start.z+t*(end.z-start.z)+offset*Math.cos(angle);
      }
      for(const v of [x,y,z]){
        const j=at%3;
        min[j]=Math.min(min[j],v);max[j]=Math.max(max[j],v);
        xyz[at++]=v;
      }
    }
    total+=indices.length/3;
    return {side,index,xyz,indices,panelEnd};
  }).filter(m=>m.indices.length);
  return {meshes,triangles:total,dims:max.map((x,j)=>x-min[j]),center:max.map((x,j)=>(x+min[j])/2)};
}
// Test des axes séparateurs sur les prismes triangulaires des pans droits.
// Les contacts tangents et les surfaces cintrées ne sont pas des pénétrations.
const subtract=(a,b)=>a.map((x,i)=>x-b[i]);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const tolerance=.001;
function box(points){
  const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  for(const p of points)for(let i=0;i<3;i++){
    low[i]=Math.min(low[i],p[i]); high[i]=Math.max(high[i],p[i]);
  }
  return {low,high};
}
function overlap3(a,b){
  return a.low.every((v,i)=>v+tolerance<b.high[i]&&b.low[i]+tolerance<a.high[i]);
}
function prism(points){
  const [a,back,b,,c]=points;
  const edges=[subtract(a,b),subtract(b,c),subtract(c,a),subtract(back,a)];
  const normals=[edges[3],...edges.slice(0,3).map(e=>cross(e,edges[3]))];
  return {points,edges,normals,...box(points)};
}
function penetrate(a,b){
  if(!overlap3(a,b))return false;
  function separates(axis){
    const length=Math.hypot(...axis);
    if(length<1e-9)return false;
    const u=a.points.map(p=>dot(p,axis)),v=b.points.map(p=>dot(p,axis));
    return Math.max(...u)<=Math.min(...v)+length*tolerance||
           Math.max(...v)<=Math.min(...u)+length*tolerance;
  }
  if(a.normals.some(separates)||b.normals.some(separates))return false;
  for(const e of a.edges)for(const f of b.edges)if(separates(cross(e,f)))return false;
  return true;
}
function contacts(d,progress=1){
  const panels=mesh(d,progress,true).meshes.map(({side,index,xyz,indices,panelEnd})=>{
    const at=i=>[xyz[3*i],xyz[3*i+1],xyz[3*i+2]];
    const prisms=[];
    for(let i=0;i<panelEnd;i+=6){
      const points=[];
      for(let j=i;j<i+3;j++)points.push(at(indices[j]),at(indices[j]+1));
      prisms.push(prism(points));
    }
    return {id:[side,index],prisms,...box(prisms.flatMap(p=>[p.low,p.high]))};
  });
  const hits=[];
  panels.forEach((a,i)=>{
    for(let j=0;j<i;j++){
      const b=panels[j];
      if(overlap3(a,b)&&a.prisms.some(x=>b.prisms.some(y=>penetrate(x,y))))
        hits.push({a:a.id,b:b.id});
    }
  });
  return hits;
}
// Orthographic top projection. Split each crease at the actual depth
// transitions, including partly covered holes and overlapping returns.
function topView(d){
  const g=cached(d);
  if(g.top)return g.top;
  const model=mesh(d),edges=new Map(),faces=[],visible=[],hidden=[];
  const id=p=>p.map(x=>Math.round(x*1e4)).join(',');
  const cross2=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  for(const {xyz,indices} of model.meshes){
    const pts=Array.from({length:xyz.length/3},(_,i)=>[xyz[3*i],xyz[3*i+1],xyz[3*i+2]]);
    const keys=pts.map(id);
    for(let i=0;i<indices.length;i+=3){
      const ids=[indices[i],indices[i+1],indices[i+2]];
      const [a,b,c]=ids.map(j=>pts[j]);
      const n=cross(subtract(b,a),subtract(c,a)),size=Math.hypot(...n);
      if(size<1e-9)continue;
      const normal=n.map(v=>v/size);
      if(Math.abs(normal[2])>1e-6){
        const ring=n[2]>0?[a,b,c]:[a,c,b];
        faces.push({ring,normal,x0:Math.min(a[0],b[0],c[0]),x1:Math.max(a[0],b[0],c[0]),
          y0:Math.min(a[1],b[1],c[1]),y1:Math.max(a[1],b[1],c[1]),z:Math.max(a[2],b[2],c[2])});
      }
      for(let j=0;j<3;j++){
        const u=ids[j],v=ids[(j+1)%3];
        const key=keys[u]<keys[v]?keys[u]+'|'+keys[v]:keys[v]+'|'+keys[u];
        const old=edges.get(key);
        if(!old)edges.set(key,{a:pts[u],b:pts[v],normal});
        else{
          old.join=true;
          // Only show sharp boundaries and silhouettes in plan. A wall
          // seen edge-on keeps both thickness outlines at its tangencies.
          const z=normal[2],prev=old.normal[2];
          const edgeOn=(Math.abs(z)<1e-6)!==(Math.abs(prev)<1e-6);
          old.draw=Math.abs(dot(old.normal,normal))<.96||edgeOn||prev*z < -1e-10;
        }
      }
    }
  }
  for(const {a,b,join,draw} of edges.values()){
    if(join&&!draw)continue;
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    if(Math.hypot(dx,dy)<eps)continue;
    const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]),y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]),z0=Math.min(a[2],b[2]);
    const occluded=[];
    for(const f of faces){
      if(f.x1<x0||f.x0>x1||f.y1<y0||f.y0>y1||f.z<=z0+.001)continue;
      let lo=0,hi=1;
      const {ring:r,normal:n}=f;
      // Clip to the three projected half planes, then behind the surface.
      const depth=p=>dot(n,subtract(r[0],p))/n[2]-.001;
      for(let j=0;j<4&&lo<hi;j++){
        const u=j===3?depth(a):cross2(r[j],r[(j+1)%3],a);
        const v=j===3?depth(b):cross2(r[j],r[(j+1)%3],b);
        if(u<0&&v<0){hi=0;break;}
        if(u<0)lo=Math.max(lo,u/(u-v));
        else if(v<0)hi=Math.min(hi,u/(u-v));
      }
      if(hi-lo>eps)occluded.push([lo,hi]);
      if(lo===0&&hi===1)break;
    }
    const at=t=>[a[0]+t*dx,a[1]+t*dy];

    let t=0;
    for(const [lo,hi] of occluded.sort((a,b)=>a[0]-b[0])){
      if(hi<=t)continue;
      if(lo>t+eps)visible.push([at(t),at(lo)]);
      hidden.push([at(Math.max(t,lo)),at(hi)]);
      t=hi;
    }
    if(t<1-eps)visible.push([at(t),at(1)]);
  }
  return g.top={visible,hidden,faces:faces.map(f=>f.ring),dims:model.dims,center:model.center};
}
function sectionView(d,axis){
  const g=cached(d),first=axis*2;
  const point=(side,p,offset=0,along=0)=>[
    sign(side)*(g.half[side]+p.x-offset*Math.sin(p.a)+along*Math.cos(p.a)),
    p.z+offset*Math.cos(p.a)+along*Math.sin(p.a)];
  const skin=offset=>[...g.folded[first].map(p=>point(first,p,offset)).reverse(),
    ...g.folded[first+1].map(p=>point(first+1,p,offset))];
  const panels=[first,first+1].map(side=>g.parts[side].map((part,i)=>{
    const end=(i+1)*(N+1),nodes=g.folded[side],a=nodes[end-1],b=nodes[end];
    const corners=[point(side,a,d.t/2),point(side,b,d.t/2),point(side,b,-d.t/2),point(side,a,-d.t/2)];
    return {corners,segment:[point(side,a),point(side,b)],
      bend:nodes.slice(end-N-1,end).map(p=>point(side,p)),
      dim:[point(side,a,0,-part.back),point(side,b,0,g.parts[side][i+1]?.back||0)]};
  }));
  return {outline:skin(d.t/2).concat(skin(-d.t/2).reverse()),panels,
    ends:[first,first+1].map(side=>point(side,g.folded[side].at(-1)))};
}
root.BendGeo={passGroups,passCount,topView,sectionView,calculate,mesh,targets,contacts,croquage};
if(typeof module!=='undefined')module.exports=root.BendGeo;
})(globalThis);
