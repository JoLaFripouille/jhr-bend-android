(()=>{
'use strict';
const $=id=>document.getElementById(id),post=o=>window.ReactNativeWebView?.postMessage(JSON.stringify(o)),copy=o=>JSON.parse(JSON.stringify(o));
const example=()=>({base:[400,200],edges:Array.from({length:4},()=>[[42,90]]),t:2,v:16,rep:'EX-01',material:'Acier S235JRG2',cuts:[-150,150].flatMap(x=>[-60,60].map(y=>['circle',x,y,9])),corners:{gap:1,relief:'round',size:3,depth:5},machine:BendPress.machine.name,tangent:true,trims:{},sections:[0,0],projections:[],print_layout:{}});
let d,g,mode='view',step=false,stepName='',undo=[],redo=[],progress=1,timer,toast,revision=0;
const fmt=n=>String(+n.toFixed(2)).replace('.',',');
function notice(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toast);toast=setTimeout(()=>$('toast').hidden=true,4400)}
$('toast').onclick=()=>$('toast').hidden=true;
function stop(){cancelAnimationFrame(timer);timer=0;$('play').textContent='Lecture'}
let checked,worker,review;
const savedReviews=new Map();
function schedule(sheet,geometry,finish){
  const {print_layout,project,designation,finish:surfaceFinish,profile,quantity,rep,...shape}=sheet;
  const key=JSON.stringify(shape);
  const pool=[],button=$('endSearch');
  let ended=false,best,orders,skip,pending=0,total=0;
  function terminate(){
    ended=true;
    for(const w of pool)w.terminate();
    button.hidden=true;button.onclick=null;
  }
  function done(result,cache=true){
    if(ended)return;
    terminate();
    if(cache&&result&&!result.error){
      if(savedReviews.size>=4)savedReviews.delete(savedReviews.keys().next().value);
      savedReviews.set(key,result);
    }
    finish(result||{error:true});
  }
  function create(){
    const url=URL.createObjectURL(new Blob([window.scanSource],{type:'text/javascript'}));
    try{
      const w=new Worker(url);
      pool.push(w);
      w.addEventListener('message',e=>{
        if(!e.data?.progress)return;
        e.stopImmediatePropagation();
        if(ended)return;
        const {attempt,phase,index,n}=e.data.progress;
        const [base,weight]=({'Reprise':[0,15],'Pans':[15,5],'Pli':[20,50],'Transfert':[70,30]})[phase]||[0,0];
        const percent=Math.floor(base+weight*(index-1)/n);
        $('calcPercent').textContent=weight?'≈ '+percent+' %':'';
        $('calculDetail').textContent=(attempt?'Essai '+attempt+' · ':'')+phase+' '+index+'/'+n;
      });
      w.onerror=()=>done(best||{error:true},false);
      return w;
    }finally{URL.revokeObjectURL(url)}
  }
  function next(w){
    if(ended)return;
    let order;
    do{order=orders.next().value}while(order&&skip.has(order.join()));
    if(!order){if(!pending)done(best);return}
    pending++;
    w.onmessage=({data})=>{
      if(ended)return;
      pending--;total++;
      if(data?.error){done(best,false);return}
      if(data&&data.events.length<best.events.length)best=data;
      if(!best.events.length){done(best);return}
      $('calculDetail').textContent=total+' ordres examinés';
      $('check').textContent=total+' ordres examinés · '+best.events.length+' alerte(s) restante(s)';
      next(w);
    };
    w.postMessage({d:sheet,order});
  }
  if(savedReviews.has(key))queueMicrotask(()=>done(savedReviews.get(key)));
  else try{
    const w=create();
    w.onmessage=({data})=>{
      if(ended)return;
      if(data.error||data.setup.error||!data.events.length||sheet.passMode||data.turnover){done(data);return}
      best=data;
      orders=BendPress.sequences(geometry);
      skip=new Set(data.tried.map(order=>order.join()));
      total=skip.size;
      button.hidden=false;
      button.onclick=()=>done(best,false);
      next(w);
      // N'ouvrir le deuxième travailleur que si un autre ordre reste à traiter.
      if(!ended&&navigator.hardwareConcurrency>=4){
        const spare=orders.next();
        if(!spare.done){
          const rest=orders;
          orders=(function*(){yield spare.value;yield* rest})();
          try{next(create())}catch{}
        }
      }
    };
    w.postMessage({d:sheet});
  }catch{queueMicrotask(()=>done({error:true}))}
  return {terminate};
}
function checkSetup(){
  if(checked===g)return;
  checked=g;
  worker?.terminate();
  review={setup:BendPress.single(g),pending:true};
  $('calculDetail').textContent=g.lines.length+' pli'+(g.lines.length>1?'s':'')+' · Vérification';
  $('calcPercent').textContent='';
  $('calcul').hidden=false;
  $('cancelCalc').onclick=()=>{
    stop();worker?.terminate();worker=null;
    $('calcul').hidden=true;
    review={setup:BendPress.single(g),events:[],error:'Calcul annulé'};
    $('check').textContent='Calcul annulé';
    $('play').disabled=false;$('play').textContent='Recalculer';
    $('pos').disabled=true;
  };
  $('check').textContent=BendPress.splitCroquage(g)?'Calcul des passes et contrôle des collisions…':'Comparaison des postes et contrôle des collisions…';
  for(const [i,b] of [...$('steps').children].entries()){
    b.disabled=true;b.classList.remove('collision');b.textContent='Pli '+(i+1);
  }
  const key=g;
  function finish(result){
    if(key!==g||key!==checked)return;
    $('calcul').hidden=true;
    worker?.terminate();worker=null;
    review=result.error?{setup:review.setup,events:[],error:result.error}:result;
    $('check').textContent=result.error?(typeof result.error==='string'?result.error:'Contrôle indisponible'):review.setup.error?'Montage indisponible':
      review.setup.stations.length+' poste(s) · Contrôle par positions'+
      (review.setup.byFold.some(s=>s.inset)?' · * Retrait théorique à vérifier':' · poinçon et matrice');
    if(review.turnover){
      const ids=review.setup.order;
      const i=ids.findIndex((v,k)=>k&&Math.abs(v-ids[k-1])>1);
      if(i>0)$('check').textContent='Reprise après '+i+' passes'+(review.turnAngle?' à '+fmt(+review.turnAngle.toFixed(2))+'°':'')+' · Fin au pli '+(ids.at(-1)+1);
      if(review.setup.manual?.length)$('check').textContent+=' · '+review.setup.manual.length+' manuelles';
    }
    if(review.events.length)$('check').textContent+=' · Collision';
    for(const [i,b] of [...$('steps').children].entries()){
      if(!i)delete $('steps').dataset.limit;
      b.dataset.source=review.setup?.order?.[i]??i;
      b.textContent='Pli '+((review.setup?.order?.[i]??i)+1);
      const events=review.events.filter(e=>e.index===i);
      b.disabled=!!review.setup.error;
      if(events.length){
        b.classList.add('collision');
        b.textContent+=' · Collision ↗';
        let j=0;
        b.onclick=()=>{stop();at(events[j++%events.length].p)};
      }else b.onclick=()=>{stop();at((i+1)/g.lines.length)};
    }
    at(progress);
  }
  const pass=$('passMode');
  pass.hidden=!BendPress.splitCroquage(g);
  worker=schedule(pass.hidden||pass.value==='auto'?d:{...d,passMode:pass.value},g,finish);
}
function at(value,fit=false){
  if(step)return;
  progress=Math.max(0,Math.min(1,value));
  if(mode==='playback'&&g.lines.length)checkSetup();
  const press=mode==='playback'&&g.lines.length?BendPress.frame(d,g,progress,review.setup):null;
  const contacts=press&&!press.error?BendPress.toolContacts(press):[];
  const n=g.lines.length,idx=press?.index??Math.max(0,Math.ceil(n*progress)-1),source=press&&review.setup.order?review.setup.order[idx]:idx,line=g.lines[source];
  const hits=BendGeo.contacts(press&&review.setup.order?{...d,simOrder:review.setup.order}:d,press?.foldProgress??progress);
  const focus=hits.length?{side:hits[0].a[0],index:hits[0].a[1]}:mode==='playback'&&progress?line:null;
  if(press){
    $('machine').textContent=BendPress.machine.name+' · 3 050 mm'+(press.error?'':' · Poste '+fmt(press.span)+' mm'+(press.station.inset?' *':''));
    $('machine').disabled=!!press.error;
    if($('machine').classList.contains('wide'))press.target={center:[0,0,50],dims:[3050,200,400]};
  }else $('machine').textContent='';
  PressCut.show(press,g,source,hits);
  BendView.show(press||BendGeo.mesh(d,progress),fit,focus,hits);
  $('phase').textContent=press?(review.setup.order?'Étape '+(idx+1)+'/'+n+' · Pli '+(source+1):'Pli '+(idx+1)+' / '+n)+(press.station?.x&&review.setup.atEnds?(press.station.x<0?' · Gauche':' · Droite'):'')+' · '+(press.manual?'Manuel · ':'')+press.phase+' · '+fmt(press.angle)+'°':!progress?'À plat':line?'Pli '+(idx+1)+' / '+n+' · '+fmt(180-Math.abs(line.turn))+'° · '+(line.turn>0?'haut':'bas'):'Sans pli';
  $('pos').value=progress*1000;
  $('size').textContent=(d.rep||'Tôle')+' · '+n+' pli'+(n>1?'s' :'');
  if(mode!=='model')$('summary').textContent='K 0,44 · V'+fmt(d.v)+' · Développé ≈ '+g.flat.map(fmt).join(' × ')+' mm';
  $('alert').textContent=press?.error|| (hits.length?'Contact possible entre pans droits · '+hits.length+' paire(s)':g.warnings.slice(1).join(' · '));
  if(press&&!press.error){
    const {ref,angle}=BendPress.toolChoice(d,g);
    if(g.lines.some(l=>180-Math.abs(l.turn)<Math.max(angle,BendTools.punches[ref].angle)))
      $('alert').textContent+=' · Angle d’outil trop ouvert';
  }
  if(press?.support?.label)$('alert').textContent+=($('alert').textContent?' · ':'')+press.support.label;
  if(contacts.length){
    const tools=[...new Set(contacts.map(h=>h.tool==='punch'?'poinçon':'matrice'))];
    $('alert').textContent='Collision · '+press.phase+' · '+tools.join(' et ')+(hits.length?' · Contact entre pans':'');
  }
  $('alert').style.color=hits.length||contacts.length?'#ff8b82':'';
  $('flat').textContent=progress===0?'Replier':'Déplier';
  $('flat').disabled=!n;$('play').disabled=$('pos').disabled=!n||!!press?.error||!!(press&&(review.pending||review.error));
  for(const [i,tick] of [...$('ticks').children].entries())tick.classList.toggle('on',i===idx);
  for(const [i,el] of [...$('steps').children].entries())el.classList.toggle('on',progress>0&&i===idx);
  return !!(contacts.length||hits.length);
}
$('passMode').onchange=()=>{stop();checked=null;at(0,true)};
function syncTools(){
  const {ref,angle}=BendPress.toolChoice(d,g);
  $('reversePunch').setAttribute('aria-pressed',String(!!d.reversePunch));
  const punch=$('punch'),die=$('die');
  punch.replaceChildren();die.replaceChildren();
  for(const [id,p] of Object.entries(BendTools.punches)){
    punch.add(new Option(p.name+' R'+fmt(p.radius)+' '+p.angle+'° · '+id,id));
  }
  punch.value=ref;
  const openings=[...new Set([6,8,10,12,16,20,24,30,40,50,60,80,100,d.v])].sort((a,b)=>a-b);
  for(const v of openings)for(const a of v<=50?[78,30]:[78]){
    die.add(new Option('V'+fmt(v)+' · '+a+'°',v+'/'+a));
  }
  die.value=d.v+'/'+angle;
}
$('reversePunch').onclick=()=>{
  stop();
  try{
    commit({...d,reversePunch:!d.reversePunch},true);
    syncTools();
    notice(d.reversePunch?'Poinçon inversé':'Poinçon en position initiale');
  }catch(err){notice(err.message);}
};
for(const id of ['punch','die']){
  $(id).onpointerdown=stop;
  $(id).onchange=()=>{
    stop();
    const next=copy(d);
    if(id==='punch')next.punchRef=$('punch').value;
    else [next.v,next.dieAngle]=$('die').value.split('/').map(Number);
    try{commit(next,true);}catch(err){notice(err.message);}
    syncTools();
  };
}
function display(next,fit=false){
  stop();
  const transition=mode!==next&&(mode==='playback'||next==='playback');
  if(transition)fit=true;
  mode=next;
  $('top').hidden=$('front').hidden=mode==='playback';
  $('follow').hidden=$('leftView').hidden=$('rightView').hidden=mode!=='playback';
  $('calcul').hidden=true;
  checked=null;worker?.terminate();worker=null;
  $('check').textContent='';
  if(transition)$('follow').classList.add('on');
  if(mode!=='model')BendEditor.stop($('edit'));
  if(mode!=='model'||$('edit').hidden)document.body.classList.remove('big2d');
  $('edit').hidden=next!=='model';$('time').hidden=next!=='playback';
  $('summary').hidden=$('tabs').hidden=$('actions').hidden=step;
  for(const id of ['model','view','playback'])$(id).classList.toggle('on',id===mode);
  if(step){PressCut.hide();return}
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
  if(mode==='playback'){syncTools();$('passMode').hidden=!BendPress.splitCroquage(g)}
  if(mode==='model')BendEditor.render($('edit'),copy(d),g,commit);
  delete $('steps').dataset.limit;
  $('steps').replaceChildren();$('ticks').replaceChildren();$('machine').classList.remove('wide');
  g.lines.forEach((l,i)=>{const tick=document.createElement('i');tick.style.left=(100*(i+1)/g.lines.length)+'%';$('ticks').append(tick);});
  g.lines.forEach((l,i)=>{const b=document.createElement('button');b.dataset.source=i;b.textContent='Pli '+(i+1);b.onclick=()=>{stop();at((i+1)/g.lines.length)};$('steps').append(b)});
  at(mode==='playback'?0:1,fit);
}
function load(data,fresh=false,keepForm=false){
  if(!data||typeof data.material!=='string'||!Array.isArray(data.edges)||data.edges.length!==4||!Array.isArray(data.base)||data.base.length!==2)throw Error('Choisis une tôle JSON JHR Bend.');
  const design={...example(),...copy(data),cuts:data.cuts||[],rep:String(data.rep||'Tôle')};
  if(!data.tangent&&design.edges.some(side=>side.some(f=>Math.abs(f[1])>90)))throw Error('Réenregistre les plis fermés avec la version Windows actuelle.');
  const geometry=BendGeo.calculate(design);
  BendGeo.mesh(design,1);
  if(fresh){$('passMode').value='auto';document.body.classList.remove('big2d');Touch2D.reset();BendEditor.reset($('edit'));undo=[];redo=[];revision++}
  d=design;g=geometry;step=false;
  if(keepForm)at(mode==='playback'?progress:1);else display('model',fresh);
  try{localStorage.setItem('current',JSON.stringify(d))}catch{notice('Brouillon indisponible. Exporte le JSON pour conserver la pièce.')}
}
function commit(next,keepForm=false){const old=d;load(next,false,keepForm);undo.push(old);if(undo.length>60)undo.shift();redo=[];$('undo').disabled=false;$('redo').disabled=true;return g}
function restore(from,to){if(!from.length)return;const old=d;load(from.at(-1));from.pop();to.push(old);$('undo').disabled=!undo.length;$('redo').disabled=!redo.length}
function menu(title,actions){
  stop();const m=$('menu');m.replaceChildren();const h=document.createElement('h3');h.textContent=title;m.append(h);
  for(const [label,fn] of [...actions,['Fermer',()=>{}]]){
    const b=document.createElement('button');b.textContent=label;b.onclick=()=>{m.close();try{fn()}catch(e){notice(e.message)}};m.append(b);
  }m.showModal();
}
function animate(target){
  if(timer){stop();return}
  if(mode==='playback'&&(review.pending||review.error||review.setup.error))return;
  if(progress===target)at(target===1?0:1);
  let prev=performance.now();
  const n=g.lines.length;
  // PC: 90 steps at 45 ms and 10 at 30 ms, plus 100 transfer steps at 30 ms.
  function playbackTime(p){
    const units=p*n,i=Math.max(0,Math.ceil(units)-1),t=units-i;
    return i===0?t*4350:4350+(i-1)*7350+(t<.31?3000*t/.31:3000+4350*(t-.31)/.69);
  }
  function playbackProgress(ms){
    if(ms<=4350)return ms/4350/n;
    const i=Math.floor((ms-4350)/7350)+1,t=(ms-4350)%7350;
    return (i+(t<3000 ? .31*t/3000:.31+.69*(t-3000)/4350))/n;
  }
  let elapsed=playbackTime(progress),deadline=prev;
  function tick(now){
    if(now>=deadline-.5&&now>prev){
      deadline=Math.max(deadline+1000/60,now+8);
      const dt=now-prev;prev=now;
      if(mode==='playback'){
        elapsed+=dt*Number($('rate').value);
        const next=playbackProgress(Math.min(elapsed,playbackTime(1)));
        const hit=review.events?.find(e=>e.p>=progress-1e-9&&e.p<=next);
        const contact=at(hit?hit.p:next);
        if(hit||contact){
          stop();notice('Lecture arrêtée au contact');return;
        }
      }else at(progress+Math.sign(target-progress)*dt/(340*n));
      if(Math.abs(progress-target)<1e-8){stop();return}
    }
    timer=requestAnimationFrame(tick);
  }
  $('play').textContent='Pause';timer=requestAnimationFrame(tick)
}
function projectSettings(returnToPlan=false){
  stop();
  BendProject.open(d,next=>{
    const geometry=({rep,project,designation,quantity,profile,finish,print_layout,...shape})=>JSON.stringify(shape);
    if(geometry(next)!==geometry(d)||step)load(next,true);
    else{
      d=next;
      localStorage.setItem('current',JSON.stringify(d));
      for(const saved of [...undo,...redo]){
        for(const k of ['project','designation','rep','quantity','profile','finish','print_layout'])saved[k]=copy(d[k]??'');
      }
      at(progress);
    }
  });
  if(returnToPlan)document.querySelector('.bp-project[open]').addEventListener('close',previewPlan,{once:true});
}
function previewPlan(){
  if(step)return notice('Le plan A3 nécessite une tôle modélisée ou son JSON.');
  BendPlan.open(d,g,(layout,exportPDF)=>{
    const data=exportPDF?BendExports.pdf(d,g,layout):null;
    const updated={...d.print_layout};
    for(const k of ['flat','x','y','iso','table'])delete updated[k];
    Object.assign(updated,BendExports.saveLayout(layout));
    if(JSON.stringify(updated)!==JSON.stringify(d.print_layout)){
      d.print_layout=updated;
      try{localStorage.setItem('current',JSON.stringify(d))}catch{notice('Exporte le JSON pour conserver cette mise en page.')}
    }
    if(data)post({save:{name:d.rep,format:'pdf',data}});
  },projectSettings);
}
function exportFile(format){
  let data;
  if(format==='json'){
    const bytes=new TextEncoder().encode(JSON.stringify(d,null,2));let str='';
    for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.slice(i,i+8192));
    data=btoa(str);
  }else data=BendExports[format](d,g);
  post({save:{name:d.rep,format,data}});
}
$('new').onclick=()=>menu('Créer une tôle',[
 ['Paramètres projet',()=>projectSettings()],
 ['Tôle vierge',()=>load(BendProject.inherit(d,{...example(),rep:'Tôle',edges:[[],[],[],[]],cuts:[]}),true)],
 ['Bac de démonstration',()=>load(example(),true)],
 ['Exemple · Croquage R22 ext.',()=>commit(BendGeo.croquage({...example(),rep:'CROQ-01',base:[65,150],t:2,v:12,edges:[[],[[60,90]],[],[]],cuts:[],designation:'Croquage R22 ext. - essai',print_layout:{orientation:'Avant droit'}},1,0,20,90))],
 ...(step?[['Reprendre le dessin',()=>load(d,true)]]:[]),
]);
$('open').onclick=()=>{stop();post({pick:true})};
$('undo').onclick=()=>restore(undo,redo);$('redo').onclick=()=>restore(redo,undo);
$('save').onclick=()=>menu('Exporter dans un dossier',[
 ['JSON · Tôle modifiable',()=>exportFile('json')],
 ['PDF · Plan de pliage A3',previewPlan],
 ['DXF · Développé',()=>exportFile('dxf')],
 ['Paramètres projet',()=>projectSettings()]]);
for(const id of ['model','view','playback'])$(id).onclick=()=>display(id);
$('leftView').onclick=()=>BendView.side(-1);
$('rightView').onclick=()=>BendView.side(1);
$('machine').onclick=()=>{
  if(PressCut.main()){PressCut.swap();}
  const wide=$('machine').classList.toggle('wide');
  $('follow').classList.toggle('on',!wide);at(progress,true);
};
$('follow').onclick=()=>{
  $('machine').classList.remove('wide');
  if($('follow').classList.toggle('on')){BendView.center();at(progress);}
};
$('reset').onclick=()=>{
  if(PressCut.main()){Touch2D.reset('press');return}
  if(mode==='playback'){$('machine').classList.remove('wide');$('follow').classList.add('on');at(progress,true);}
  else BendView.iso();
};$('top').onclick=()=>BendView.top();$('front').onclick=()=>BendView.front();
$('flat').onclick=()=>{stop();if(mode==="playback")display("view",true);animate(progress>0?0:1)};
$('play').onclick=()=>{
  if(review?.error==='Calcul annulé'){
    checked=null;stop();at(0);return;
  }
  animate(1);
};
$('pos').oninput=e=>{stop();at(+e.target.value/1000)};
document.addEventListener('message',e=>{
 try{
  const cmd=JSON.parse(e.data);
  if(cmd.start)stepName=cmd.name;
  if(cmd.loaded){step=true;display('view');$('size').textContent=stepName+' · '+cmd.loaded.dims.map(fmt).join(' × ')+' mm';$('alert').textContent='STEP · Consultation 3D · Créer tôle pour reprendre le dessin'}
  if(cmd.design)load(JSON.parse(cmd.design.replace(/^\uFEFF/,'')),true);
  if(cmd.notice)notice(cmd.notice);
  if(cmd.back){const job=document.querySelector('.bp-confirm[open]')||document.querySelector('.bp-project[open]');if(job){job.close();return}if(BendPlan.back())return;const popup=document.querySelector('#edit dialog[open]');if(popup)popup.close();else if($('menu').open)$('menu').close();else if(step)load(d,true);else if(mode!=='view')display('view');else post({exit:true})}
 }catch(e){notice(e.message)}
});
let saved;try{saved=JSON.parse(localStorage.getItem('current'))}catch{}
try{load(saved?BendProject.resolve(saved):example(),true)}catch(e){notice(e.message);load(example(),true)}
display('view');BendView.iso();
})();
