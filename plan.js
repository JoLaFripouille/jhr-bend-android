window.BendPlan=(()=>{
  let close;
  const names={flat:'Développé',x:'Coupe A-A',y:'Coupe B-B',iso:'Vue 3D',table:'Tableau'};
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function open(d,g,save,project){
    const panel=document.createElement('section');
    panel.id='plan';
    panel.innerHTML=`<header><button id="leave">Retour</button><button id="job">Projet</button>
      <span class="pager"><button id="prev">‹</button><span id="page"></span><button id="next">›</button></span>
      <button class="accent" id="print">Exporter PDF</button></header>
      <div class="board"><div class="paper"></div></div>
      <div class="hint"></div><footer>
      <div class="settings"><select id="target" aria-label="Vue"></select><select id="setting"></select><button id="caption">Titre</button></div>
      <div class="settings" id="sectionTools" hidden><button id="rotateCut">↻ Pivoter de 90°</button><button id="hideCut">Masquer la coupe</button></div>
      <div class="settings"><button id="fit">Cadrer</button><button id="revert">↶ Annuler</button><button id="snap" class="on">Guides</button><button id="resetPlan">Réinitialiser</button><select id="swap" style="min-width:132px" aria-label="Échanger avec"></select><select id="indexPlan" style="min-width:96px" aria-label="Indice"></select></div></footer>`;
    const q=s=>panel.querySelector(s),board=q('.board'),paper=q('.paper'),hint=q('.hint');
    let layout=BendExports.readLayout(d.print_layout||{}),page=0,scene,key='flat',title=false,zoom=1,ox=0,oy=0,drag,pinch,last;
    const history=[],touches=new Map();
    const clean=()=>{layout.offsets??={};layout.titles??={};layout.scales??={};layout.sections2d??={}};
    clean();
    const warn=text=>{hint.textContent=text;hint.classList.add('warn')};
    function position(){
      const w=420*zoom,h=297*zoom;
      ox=clamp(ox,Math.min(0,board.clientWidth-w),Math.max(0,board.clientWidth-w));
      oy=clamp(oy,Math.min(0,board.clientHeight-h),Math.max(0,board.clientHeight-h));
      Object.assign(paper.style,{width:w+'px',height:h+'px',left:ox+'px',top:oy+'px'});
    }
    const fitScale=()=>Math.min((board.clientWidth-10)/420,(board.clientHeight-10)/297);
    function fit(){
      zoom=Math.max(.1,fitScale());ox=(board.clientWidth-420*zoom)/2;oy=(board.clientHeight-297*zoom)/2;position();
    }
    function box([x,y,w,h],className){
      const el=document.createElement('i');el.className=className;
      Object.assign(el.style,{left:x/4.2+'%',top:y/2.97+'%',width:w/4.2+'%',height:h/2.97+'%'});
      paper.append(el);return el;
    }
    function controls(){
      paper.querySelectorAll('i').forEach(el=>el.remove());
      const keys=Object.keys(scene.boxes);
      const cut=key==='x'||key==='y',hidden=cut&&!keys.includes(key);
      q('#sectionTools').hidden=!cut;
      q('#rotateCut').hidden=hidden;
      q('#hideCut').textContent=hidden?'Réafficher la coupe':'Masquer la coupe';
      q('#swap').hidden=hidden;
      if(!scene.titles[key])title=false;
      const target=q('#target'),setting=q('#setting');
      target.replaceChildren(...Object.keys(names).map(k=>new Option(names[k]+(keys.includes(k)?'':' · masquée'),k)));target.value=key;
      q('#swap').replaceChildren(new Option('Échanger avec…',''),...keys.filter(k=>k!==key).map(k=>new Option(names[k],k)));
      const index=layout.revision||'A';
      q('#indexPlan').replaceChildren(...Array.from(new Set([...('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),index]),v=>new Option('Indice '+v,v)));
      q('#indexPlan').value=index;
      q('#caption').hidden=!scene.titles[key];q('#caption').classList.toggle('on',title);
      q('#revert').disabled=!history.length;
      setting.hidden=hidden||key==='table';
      if(key==='iso'){
        setting.setAttribute('aria-label','Orientation');
        setting.replaceChildren(...['Automatique','Face','Dos','Gauche','Droite','Avant droit','Avant gauche','Arrière droit','Arrière gauche'].map(v=>new Option(v,v)));
        setting.value=layout.orientation||'Automatique';
      }else if(!setting.hidden){
        setting.setAttribute('aria-label','Échelle');
        const n=layout.scales[key]||0,ratio=v=>v<1?1/v+':1':'1/'+String(v).replace('.',',');
        setting.replaceChildren(new Option('Échelle auto · '+ratio(scene.scales[key]),0),
          ...[...new Set([.2,.5,1,2,2.5,3,4,5,6,8,10,12,15,20,25,30,40,50,75,100,n])].filter(Boolean).sort((a,b)=>a-b).map(i=>new Option('Échelle '+ratio(i),i)));
        setting.value=n;
      }
      q('.pager').hidden=scene.pages<2;q('#page').textContent=(page+1)+'/'+scene.pages;
      q('#prev').disabled=!page;q('#next').disabled=page+1>=scene.pages;
      for(const k of keys)box(scene.boxes[k],k===key&&!title?'box focus':'box');
      if(title)box(scene.titles[key],'box focus caption');
      hint.classList.remove('warn');
      hint.textContent=title?'Glisse le titre pour le déplacer.':'Glisse une vue · Double touche sur un titre · Pince pour zoomer';
      const outside=keys.filter(k=>{const [x,y,w,h]=scene.boxes[k];return x<0||y<0||x+w>420||y+h>297});
      if(outside.length)warn('Hors feuille · '+outside.map(k=>names[k]).join(', '));
    }
    function render(){
      scene=BendExports.preview(d,g,layout,page);
      paper.innerHTML=scene.svg;controls();
    }
    const snapshot=()=>JSON.stringify(layout);
    function update(fn){
      const before=snapshot();
      try{
        fn();clean();if(snapshot()===before)return;
        history.push(before);render();
        if(history.length>40)history.shift();
      }catch(e){layout=JSON.parse(history.pop()||before);render();warn(e.message)}
    }
    q('#target').onchange=e=>{key=e.target.value;title=false;controls()};
    q('#indexPlan').onchange=e=>update(()=>{layout.revision=e.target.value});
    q('#swap').onchange=e=>{
      const other=e.target.value;if(!other)return;
      update(()=>{
        for(const [k,dest] of [[key,other],[other,key]]){
          const a=scene.boxes[k],b=scene.boxes[dest],off=layout.offsets[k]||[0,0];
          layout.offsets[k]=[0,1].map(i=>{
            const max=(i?297:420)-a[i+2];
            const origin=b[i]+(b[i+2]-a[i+2])/2;
            return off[i]+(max<0?max/2:clamp(origin,0,max))-a[i];
          });
        }
        title=false;
      });
    };
    q('#caption').onclick=()=>{title=!title;controls()};
    q('#hideCut').onclick=()=>update(()=>{
      const cut=layout.sections2d[key]??={};
      cut.hidden=!cut.hidden;title=false;
    });
    q('#rotateCut').onclick=()=>update(()=>{
      const cut=layout.sections2d[key]??={};
      cut.turns=((cut.turns||0)+1)%4;title=false;
      fitView();
    });
    q('#setting').onchange=e=>update(()=>{
      if(key==='iso'){delete layout.rotation;layout.orientation=e.target.value}
      else layout.scales[key]=Number(e.target.value);
      fitView();
    });
    function fitView(){
      const [x,y,w,h]=BendExports.preview(d,g,layout,page).boxes[key],off=layout.offsets[key]||[0,0];
      layout.offsets[key]=[off[0]+(w>410?(420-w)/2:clamp(x,5,415-w))-x,off[1]+(h>287?(297-h)/2:clamp(y,5,292-h))-y];
    }
    q('#revert').onclick=()=>{if(history.length){layout=JSON.parse(history.pop());render()}};
    q('#resetPlan').onclick=()=>update(()=>{layout={revision:layout.revision};fit()});
    q('#snap').onclick=e=>e.target.classList.toggle('on');
    q('#prev').onclick=()=>{page--;render()};q('#next').onclick=()=>{page++;render()};
    q('#fit').onclick=fit;
    const observer=new ResizeObserver(fit);
    function finish(print){
      try{save(layout,print)}catch(e){warn(e.message);return}
      observer.disconnect();panel.remove();close=null;
    }
    q('#job').onclick=()=>{finish(false);if(!close)project(true)};
    q('#leave').onclick=()=>finish(false);q('#print').onclick=()=>finish(true);
    function point(e){
      const r=board.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
    }
    function pair(){
      const [[a,b],[x,y]]=[...touches.values()];return [(a+x)/2,(b+y)/2,Math.max(1,Math.hypot(a-x,b-y))];
    }
    board.onpointerdown=e=>{
      board.setPointerCapture(e.pointerId);
      const [a,b]=point(e);touches.set(e.pointerId,[a,b]);
      if(touches.size>=2){
        if(drag?.moved&&drag.node)render();
        drag=last=null;
        const [x,y,dist]=pair();pinch={x:(x-ox)/zoom,y:(y-oy)/zoom,dist,zoom};return;
      }
      const x=(a-ox)/zoom,y=(b-oy)/zoom;
      const hit=([l,t,w,h],pad=0)=>x>=l-pad&&x<=l+w+pad&&y>=t-pad&&y<=t+h+pad;
      const twice=last&&performance.now()-last.t<380&&Math.hypot(last.a-a,last.b-b)<18;
      const caption=Object.keys(scene.titles).find(k=>hit(scene.titles[k],7/zoom));
      const picked=twice&&caption||title&&key===caption&&key||[key,...Object.keys(scene.boxes)].find(k=>scene.boxes[k]&&hit(scene.boxes[k]));
      if(picked){title=!!(picked===caption&&(twice||title&&key===picked));key=picked;controls()}
      drag={a,b,ox,oy,node:picked?q((title?'#title-':'#view-')+key):null};
    };
    board.onpointermove=e=>{
      if(!touches.has(e.pointerId))return;
      const [a,b]=point(e);touches.set(e.pointerId,[a,b]);
      if(pinch&&touches.size>=2){
        const [x,y,dist]=pair();zoom=clamp(pinch.zoom*dist/pinch.dist,fitScale(),fitScale()*12);
        ox=x-pinch.x*zoom;oy=y-pinch.y*zoom;position();return;
      }
      if(!drag||(!drag.moved&&Math.hypot(a-drag.a,b-drag.b)<4))return;
      drag.moved=true;
      if(!drag.node){ox=drag.ox+a-drag.a;oy=drag.oy+b-drag.b;position();return}
      paper.querySelectorAll('.guide').forEach(el=>el.remove());
      const rect=title?scene.titles[key]:scene.boxes[key];
      const delta=[(a-drag.a)/zoom,(b-drag.b)/zoom];
      for(const i of [0,1]){
        const size=i?297:420;
        if(q('#snap').classList.contains('on')){
          let best=4/zoom,guide,shift=0;
          for(const [k,r] of Object.entries(scene.boxes)){
            if(k===key&&!title)continue;
            for(const fraction of title?[.5]:[0,.5,1]){
              const pos=r[i]+r[i+2]*fraction,diff=pos-rect[i]-delta[i]-rect[i+2]*fraction;
              if(Math.abs(diff)<best){best=Math.abs(diff);guide=pos;shift=diff}
            }
          }
          if(guide!=null){delta[i]+=shift;box(i?[0,guide,420,1/zoom]:[guide,0,1/zoom,297],'guide')}
        }
        const span=size-rect[i+2];
        delta[i]=clamp(delta[i]+rect[i],Math.min(span,0),Math.max(span,0))-rect[i];
      }
      drag.delta=delta;
      drag.node.setAttribute('transform','translate('+delta.join(' ')+')');
      q('.focus').style.transform='translate('+delta.map(v=>v*zoom+'px').join(',')+')';
    };
    board.onpointerup=board.onpointercancel=e=>{
      touches.delete(e.pointerId);
      if(drag?.delta){
        const store=title?layout.titles:layout.offsets;
        if(e.type==='pointercancel')render();
        else update(()=>{store[key]=drag.delta.map((v,i)=>Math.round(((store[key]?.[i]||0)+v)*100)/100)});
      }
      last=drag&&!drag.moved&&e.type==='pointerup'?{a:drag.a,b:drag.b,t:performance.now()}:null;
      drag=null;if(touches.size<2)pinch=null;
    };
    document.body.append(panel);
    try{fit();render();observer.observe(board);close=()=>finish(false)}
    catch(e){panel.remove();throw e}
  }
  return {open,back(){if(!close)return false;close();return true}};
})();
