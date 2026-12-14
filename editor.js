/* Touch editor. Commit a complete Windows-compatible copy for each command. */
(() => {
  'use strict';
  const ns='http://www.w3.org/2000/svg';
  const sides=['X−','X+','Y−','Y+'];
  const materials=['Acier S235JRG2','Acier S355J2G3','Inox 304','Inox 316','Aluminium','Aluminium 5754 H22 (< 4 mm)','Aluminium 5083 H111','Autre matière','À renseigner'];
  const openings=[6,8,10,12,16,20,24,30,40,50,60,80,100];
  const states=new WeakMap();
  const copy=obj=>JSON.parse(JSON.stringify(obj));
  const fmt=x=>String(+Number(x).toFixed(3)).replace('.',',');
  // Parse only arithmetic. Never execute expressions as JavaScript.
  function number(raw) {
    const s=raw.trim().replaceAll(',','.').replaceAll('×','*').replaceAll('÷','/');
    if(!s || s.length>96) throw Error('Saisir une cote.');
    let i=0;
    function space(){while(i<s.length && /\s/.test(s[i]))i++;}
    function atom(){
      space();
      const c=s[i];
      if(c==='+'||c==='-'){i++;return (c==='-'?-1:1)*atom();}
      if(c==='('){i++;const v=sum();space();if(s[i++]!==')')throw Error('Parenthèse manquante.');return v;}
      const m=/^(?:\d+(?:\.\d*)?|\.\d+)/.exec(s.slice(i));
      if(!m)throw Error('Cote ou expression incorrecte.');
      i+=m[0].length;return Number(m[0]);
    }
    function product(){
      let v=atom();space();
      while(s[i]==='*'||s[i]==='/'){const op=s[i++],u=atom();v=op==='*'?v*u:v/u;space();}
      return v;
    }
    function sum(){
      let v=product();space();
      while(s[i]==='+'||s[i]==='-'){const op=s[i++],u=product();v=op==='+'?v+u:v-u;space();}
      return v;
    }
    const result=sum();
    if(i!==s.length||!Number.isFinite(result))throw Error('Expression incorrecte.');
    return result;
  }

  function el(parent,name,cls,text){
    const node=document.createElement(name);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    parent.append(node);return node;
  }
  function svg(parent,name,attrs,text){
    const n=document.createElementNS(ns,name);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    if(text!=null)n.textContent=text;
    parent.append(n);return n;
  }
  function button(parent,title,fn,cls=''){
    const b=el(parent,'button',cls,title);b.type='button';b.onclick=fn;return b;
  }
  function row(parent){return el(parent,'div','be-row');}
  function field(parent,title,value,opts){
    const label=el(parent,'label','',title);
    const input=el(label,opts?'select':'input');
    if(opts)for(const o of opts){
      const [val,txt]=Array.isArray(o)?o:[o,o];
      el(input,'option','',txt).value=val;
    }
    const numeric=typeof value==='number'&&!opts;
    input.value=numeric?fmt(value):value;
    if(!opts) {
      input.autocomplete='off';input.spellcheck=false;input.maxLength=96;
      input.onfocus=()=>input.select();
      input.oninput=()=>input.removeAttribute('aria-invalid');
    }
    input.readValue=(min=-Infinity,max=Infinity)=>{
      try{
        const n=numeric&&input.value===fmt(value)?value:number(input.value);
        if(n<min||n>max)throw Error('Valeur hors plage.');
        return n;
      }catch(e){input.focus();input.setAttribute('aria-invalid','true');throw Error(title+' · '+e.message);}
    };
    return input;
  }

  function render(root,d,g,commit){
    const ui=states.get(root)||{tab:0,side:0,cut:-1,kind:'circle'};
    states.set(root,ui);
    const summary=document.getElementById('summary');
    if(summary){
      const axis=ui.side>>1;
      summary.hidden=ui.tab!==1;
      summary.textContent='K 0,44 · V'+fmt(d.v)+' · Développé '+(axis?'Y':'X')+' ≈ '+fmt(+g.flat[axis].toFixed(2))+' mm';
    }
    let [w,h]=d.base;const cuts=d.cuts||[];
    if(ui.cut>=cuts.length)ui.cut=-1;
    const rerender=()=>render(root,d,g,commit);
    const tab=i=>{
      if(i!==ui.tab){ui.drawing=false;document.body.classList.toggle('big2d',i===1);root.scrollTop=0;}
      ui.tab=i;rerender();
    };
    const selectSide=i=>{ui.side=i;ui.fold=-1;tab(1);};
    const host=document.createElement('div');host.className='editor';
    root.replaceChildren(host);
    const nav=row(host);
    ['Tôle','Plis','Découpes','Coins'].forEach((t,i)=>button(nav,t,()=>tab(i),ui.tab===i?'on':''));
    if(ui.tab!==3){
      const controls=row(host);
      button(controls,document.body.classList.contains('big2d')?'Réduire':'Agrandir 2D',e=>{
        const big=document.body.classList.toggle('big2d');
        e.target.textContent=big?'Réduire':'Agrandir 2D';root.scrollTop=0;
      });
      if(ui.tab===1)button(controls,'↶ Annuler',()=>document.getElementById('undo').click());
      button(controls,'Cadrer',()=>Touch2D.reset(ui.tab===1?'coupe'+Math.floor(ui.side/2):'plan'));
    }
    const form=el(host,'form');
    const message=el(form,'div','be-error');
    message.setAttribute('role','alert');
    const fail=e=>{message.textContent=e.message||String(e);};
    const change=fn=>{
      try{const next=copy(d);fn(next);commit(next);}
      catch(e){fail(e);}
    };
    function submit(title,fn){
      const b=el(form,'button','primary',title);b.type='submit';
      form.onsubmit=e=>{e.preventDefault();change(fn);};
    }
    function live(fields,apply){
      const update=()=>{
        if(!host.isConnected)return;
        try{
          const next=copy(d);
          apply(next);
          message.textContent='';
          if(JSON.stringify(next)===JSON.stringify(d))return;
          const previous=form.querySelector('svg');
          g=commit(next,true);d=next;[w,h]=d.base;
          if(previous)previous.replaceWith(plan().s);
        }catch(e){fail(e);}
      };
      for(const field of fields){
        if(field.tagName==='SELECT')field.addEventListener('change',update);
        else{
          field.enterKeyHint='done';
          field.addEventListener('blur',update);
          field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();field.blur();}});
        }
      }
      form.onsubmit=e=>{e.preventDefault();update();};
    }
    function diagram(){
      return svg(form,'svg',{viewBox:'0 0 340 164',class:'be-drawing',role:'img'});
    }
    function text(s,x,y,t,color='#a3d8e6'){
      return svg(s,'text',{x,y,fill:color,'font-size':11,'text-anchor':'middle','pointer-events':'none'},t);
    }
    function line(s,x1,y1,x2,y2,stroke='#729db1',width=1){
      return svg(s,'line',{x1,y1,x2,y2,stroke,'stroke-width':width});
    }
    function plan(){
      const s=diagram(),topView=BendGeo.topView(d);
      const ext=topView.dims.map((n,i)=>n+2*Math.abs(topView.center[i]));
      const k=Math.min(250/Math.max(w,ext[0]),104/Math.max(h,ext[1])),X=x=>170+x*k,Y=y=>80-y*k;
      const left=X(-w/2),top=Y(h/2),right=X(w/2),bottom=Y(-h/2);
      const point=([x,y])=>X(x)+','+Y(y);
      const fill=topView.faces.map(r=>'M'+r.map(point).join('L')+'Z').join('');
      svg(s,'path',{d:fill,fill:'#2b4a60'});
      for(const [key,color,weight] of [['hidden','#9bb9cd',1],['visible','#d1e6f4',1.25]]){
        // Join hidden edge fragments so a dash continues around a drilled hole.
        const links=new Map(),remaining=new Map();
        const vertex=p=>p.map(x=>Math.round(x*1000)).join(',');
        for(const [a,b] of topView[key]){
          const u=vertex(a),v=vertex(b),id=[u,v].sort().join('|');
          if(u===v||remaining.has(id))continue;
          remaining.set(id,{u,v,a,b});
          for(const pt of [u,v]){
            if(!links.has(pt))links.set(pt,[]);
            links.get(pt).push(id);
          }
        }
        let paths='';
        for(const [id,edge] of remaining){
          remaining.delete(id);
          let p=edge.v;
          paths+='M'+point(edge.a)+'L'+point(edge.b);
          while(links.get(p).length===2){
            const next=links.get(p).find(k=>remaining.has(k));
            if(!next)break;
            const e=remaining.get(next);remaining.delete(next);
            paths+='L'+point(e.u===p?e.b:e.a);
            p=e.u===p?e.v:e.u;
          }
        }
        svg(s,'path',{d:paths,fill:'none',stroke:color,'stroke-width':weight,
          'vector-effect':'non-scaling-stroke','stroke-dasharray':key==='hidden'?'4 3':'none'});
      }
      for(const [i,c] of cuts.entries()){
        const style={fill:'transparent',stroke:i===ui.cut&&ui.tab===2?'#ffbf6a':'transparent','stroke-width':2};
        const shape=c[0]==='circle'?svg(s,'circle',{...style,cx:X(c[1]),cy:Y(c[2]),r:c[3]*k}):
          svg(s,'rect',{...style,x:X(Math.min(c[1],c[3])),y:Y(Math.max(c[2],c[4])),width:Math.abs(c[1]-c[3])*k,height:Math.abs(c[2]-c[4])*k});
        shape.onclick=e=>{e.stopPropagation();ui.kind=c[0];ui.cut=i;tab(2);root.scrollTop=0;};
      }
      for(const [i,[x1,y1,x2,y2]] of [[left,top,left,bottom],[right,top,right,bottom],[left,bottom,right,bottom],[left,top,right,top]].entries()){

        if(ui.tab!==2){
          const x=i===0?X(-ext[0]/2)-21:i===1?X(ext[0]/2)+21:170;
          const y=i===2?Y(-ext[1]/2)+16:i===3?Y(ext[1]/2)-16:80;
          const hit=svg(s,'rect',{x:x-18,y:y-12,width:36,height:24,rx:6,fill:'#213d50'});
          hit.onclick=()=>selectSide(i);
          text(s,x,y+4,sides[i]);
          line(s,x1,y1,x2,y2,'transparent',14).onclick=()=>selectSide(i);
        }
      }
      if(ui.tab===2)text(s,170,158,'Origine X et Y au centre');
      Touch2D.bind(s,'plan');return {s,k};
    }
    if(ui.tab===0){
      plan();
      const a=row(form),rep=field(a,'Repère',d.rep||''),material=field(a,'Matière',d.material,Array.from(new Set([d.material,...materials])));
      const b=row(form),width=field(b,'X (mm)',w),height=field(b,'Y (mm)',h);
      const c=row(form),thick=field(c,'Épaisseur (mm)',d.t),v=field(c,'Matrice',d.v,[...new Set([...openings,d.v])].sort((a,b)=>a-b).map(n=>[n,'V'+fmt(n)]));
      const suggested=()=>{
        const vs=d.edges.some(edge=>edge.some(p=>Math.abs(p[1])>102))?openings.slice(0,10):openings;
        const t=number(thick.value);
        return vs.reduce((a,b)=>Math.abs(a-8*t)<Math.abs(b-8*t)?a:b);
      };
      thick.oninput=()=>{thick.removeAttribute('aria-invalid');try{v.value=String(number(thick.value)===d.t?d.v:suggested());}catch{}};
      live([rep,material,width,height,thick,v],next=>{
        next.rep=rep.value.trim();next.material=material.value;next.base=[width.readValue(.001),height.readValue(.001)];
        next.t=thick.readValue(.1,100);next.v=v.readValue(.01,10000);if(next.v>50&&next.dieAngle===30)next.dieAngle=78;
      });
      el(form,'small','','Touchez un côté pour tracer ses plis. Les cotes acceptent les calculs, par exemple 50 + 30.');
    } else if(ui.tab===1){
      const side=ui.side,edges=d.edges[side],axis=Math.floor(side/2);
      const bars=row(form);
      ['Coupe X','Coupe Y'].forEach((value,i)=>button(bars,value,()=>selectSide(i*2),i===axis?'on':''));
      button(bars,ui.drawing?'Finir':'Ajouter un pli',()=>{
        ui.drawing=!ui.drawing;ui.fold=-1;rerender();root.scrollTop=0;
      },'primary');
      if(!ui.drawing&&!(ui.fold>=0&&ui.fold<edges.length))button(row(form),'Ajouter un croquage',()=>editCroquage(true));
      const actions=row(form);actions.classList.add('fold-actions');
      function pick(who,i){
        ui.side=who;ui.fold=i;ui.drawing=false;rerender();root.scrollTop=0;
      }
      host.classList.add('folds');
      const s=diagram(),pts=g?.sections?.[axis];
      if(!Number.isInteger(ui.fold)||ui.fold>=edges.length)ui.fold=-1;
      s.setAttribute('viewBox','0 0 340 220');
      s.classList.add('section');
      Touch2D.bind(s,'coupe'+axis,e=>{
        if(!ui.drawing)return true;
        const p=pos(e);
        return ends.every(([x,y])=>Math.hypot(p.x-x,p.y-y)*s.getScreenCTM().a>=15);
      });
      const profile=BendGeo.sectionView(d,axis);
      const arcs=BendGeo.passGroups(g).filter(a=>(g.lines[a.start].side>>1)===axis).map(a=>{
        const {side:who,index:from,turn}=g.lines[a.end],to=g.lines[a.start].index;
        const [p,q]=profile.panels[who%2][from].segment;
        const radius=g.radius+Math.hypot(q[0]-p[0],q[1]-p[1])/(2*Math.sin(Math.abs(turn)*Math.PI/180));
        return {who,from,to,radius,turn:turn*2*(to-from)};
      });
      const arcAt=(who,i)=>arcs.find(a=>a.who===who&&i>=a.from&&i<=a.to);
      const group=arcAt(side,ui.fold);
      const reach=(radius,turn)=>radius*Math.sin(Math.min(90,Math.abs(turn))*Math.PI/180);
      const setback=(who,i)=>(g.radius+d.t)*Math.tan(Math.min(90,Math.abs(d.edges[who][i]?.[1]||0))*Math.PI/360);
      for(const a of arcs){
        const {who,from,to}=a;
        const panels=profile.panels[who%2];
        a.outer=a.radius+d.t;
        a.reach=reach(a.outer,a.turn);
        a.start=panels[from].bend[0];
        a.end=panels[to].segment[0];
        a.before=(from?d.edges[who][from-1][0]:d.base[axis])-setback(who,from)-setback(from?who:who^1,from?from-1:0);
        a.after=d.edges[who][to][0]-setback(who,to)-setback(who,to+1);
      }
      const xs=profile.outline.map(p=>p[0]),ys=profile.outline.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
      const scale=Math.min(220/Math.max(1,x1-x0),110/Math.max(1,y1-y0));
      const screen=([x,y])=>[170+scale*(x-(x0+x1)/2),110-scale*(y-(y0+y1)/2)];
      const first=axis*2,base=d.edges[first].length,ends=profile.ends.map(screen);
      function drawProfile(parent,path,color,fill){
        svg(parent,'polygon',{points:path.map(screen).join(' '),fill,stroke:color,'stroke-width':1.2,'vector-effect':'non-scaling-stroke','stroke-linejoin':'round'});
      }
      drawProfile(s,profile.outline,'#c4deee','#577f99');
      const labels=[],segments=[];
      pts.slice(1).forEach((_,j)=>{
        const who=first+Number(j>base),i=j<base?base-j-1:j-base-1;
        const item=j===base?null:d.edges[who][i];
        const arc=item&&arcAt(who,i);
        const selected=item&&who===side&&(arc?group===arc:ui.fold===i);
        const panel=item&&profile.panels[who-first][i];
        const tangent=panel?!!arc||!!arcAt(who,i+1):!!arcAt(first,0)||!!arcAt(first+1,0);
        const physical=panel?panel.segment:profile.ends.map((p,j)=>profile.panels[j][0]?.bend[0]||p);
        const uStart=arcs.find(a=>panel?a.who===who&&i===a.to:a.who===first&&a.from===0);
        const uEnd=arcs.find(a=>panel?a.who===who&&i===a.from-1:a.who===first+1&&a.from===0);
        const exterior=!!(uStart||uEnd);
        const dim=tangent?physical.map(screen):panel?panel.dim.map(screen):[screen([-d.base[axis]/2,0]),screen([d.base[axis]/2,0])];
        const raw=item?item[0]:d.base[axis];
        let measured=tangent?Math.hypot(physical[0][0]-physical[1][0],physical[0][1]-physical[1][1]):raw;
        if(exterior){
          // La partie droite va du pli extérieur à la tangence du croquage.
          const start=uStart?0:(panel?setback(who,i):setback(first,0));
          const end=uEnd?0:(panel?setback(who,i+1):setback(first+1,0));
          const dir=physical[0].map((v,k)=>(physical[1][k]-v)/measured);
          dim[0]=screen(physical[0].map((v,k)=>v-dir[k]*start));
          dim[1]=screen(physical[1].map((v,k)=>v+dir[k]*end));
          measured+=start+end;
        }
        const correction=raw-measured;
        const [[x,y],[u,v]]=j<base?dim.reverse():dim;
        if(panel){
          const [[x,y],[u,v]]=panel.segment.map(screen);
          segments.push({who,i,x,y,u,v});
          if(arc){
            const bend=panel.bend.map(screen);
            for(let j=1;j<bend.length;j++){
              const [x,y]=bend[j-1],[u,v]=bend[j];segments.push({who,i,x,y,u,v});
            }
            if(selected)svg(s,'polyline',{points:bend.join(' '),fill:'none',stroke:'#ffb65c','stroke-width':3,'vector-effect':'non-scaling-stroke'});
            if(i<arc.to){
              if(selected)drawProfile(s,panel.corners,'#ffb65c','#da873b');
              return;
            }
          }
          if(selected)drawProfile(s,panel.corners,'#ffb65c','#da873b');
        }
        const len=Math.hypot(u-x,v-y)||1;
        let nx=(y-v)/len,ny=(u-x)/len;
        if((x+u-340)*nx+(y+v-220)*ny<0){nx=-nx;ny=-ny;}
        const dimGroup=svg(s,'g',{});
        for(const [a,b] of [[x,y],[u,v]]){
          line(dimGroup,a+nx*5,b+ny*5,a+nx*22,b+ny*22);
          line(dimGroup,a+nx*15-ny*2,b+ny*15+nx*2,a+nx*19+ny*2,b+ny*19-nx*2);
        }
        line(dimGroup,x+nx*17,y+ny*17,u+nx*17,v+ny*17);
        const tx=(x+u)/2+nx*30,ty=(y+v)/2+ny*30;
        const value=fmt(measured);
        const label=text(dimGroup,tx,ty+4,value,selected?'#ffbf6a':'#85e2fb');
        label.setAttribute('style','paint-order:stroke;stroke:#0c1822;stroke-width:3');
        labels.push({node:label,dimGroup,selected,tx,ty,who,i,correction,exterior,tangent:tangent&&!exterior,width:Math.max(6,value.length*3.6),item,ax:x+nx*17,ay:y+ny*17,bx:u+nx*17,by:v+ny*17});
        if(exterior){
          const a=(j<base?uEnd:uStart)?.reach||0,b=(j<base?uStart:uEnd)?.reach||0;
          const dx=(u-x)/len*scale,dy=(v-y)/len*scale;
          const ax=x-dx*a,ay=y-dy*a,bx=u+dx*b,by=v+dy*b;
          const ref=svg(s,'g',{'pointer-events':'none'}),color='#afc1cb';
          for(const [px,py] of [[ax,ay],[bx,by]]){
            line(ref,px+nx*6,py+ny*6,px+nx*43,py+ny*43,color,.65);
            line(ref,px+nx*37-ny*2,py+ny*37+nx*2,px+nx*41+ny*2,py+ny*41-nx*2,color);
          }
          line(ref,ax+nx*39,ay+ny*39,bx+nx*39,by+ny*39,color,.65);
          const tx=(ax+bx)/2+nx*47,ty=(ay+by)/2+ny*47;
          const caption='('+fmt(measured+a+b)+')';
          const node=text(ref,tx,ty+4,caption,color);
          node.setAttribute('style','paint-order:stroke;stroke:#0c1822;stroke-width:3');
          labels.push({node,dimGroup:ref,tx,ty,width:caption.length*3.6,linked:true});
        }
        if(item&&!arc){
          const [p,q]=panel.segment.map(screen),[a,b]=panel.bend.map(screen);
          const bisector=[0,1].map(k=>(q[k]-p[k])/(Math.hypot(q[0]-p[0],q[1]-p[1])||1)
            +(a[k]-b[k])/(Math.hypot(a[0]-b[0],a[1]-b[1])||1));
          const f=(arcs.length?-23:23)/(Math.hypot(...bisector)||1);
          const tx=(a[0]+p[0])/2+bisector[0]*f,ty=(a[1]+p[1])/2+bisector[1]*f;
          const caption=fmt(180-Math.abs(item[1]))+'°';
          const node=text(s,tx,ty+4,caption);labels.push({node,selected,tx,ty,who,i,item,width:caption.length*3.6,angle:true});
        }
      });
      for(const a of arcs){
        // La médiatrice de la corde passe par le milieu du croquage.
        const [x,y]=screen(a.start),[u,v]=screen(a.end);
        const len=Math.hypot(u-x,v-y)||1;
        const sign=(a.who%2?1:-1)*Math.sign(a.turn);
        const dx=(y-v)/len*sign,dy=(u-x)/len*sign;
        const sag=scale*(a.outer-(a.radius+d.t/2)*Math.cos(Math.abs(a.turn)*Math.PI/360));
        const rx=(x+u)/2+dx*sag,ry=(y+v)/2+dy*sag;
        const dimGroup=svg(s,'g',{}),value='Ø'+fmt(2*a.outer);
        const offset=Math.max(36,Math.min(56,a.outer*scale));
        const tx=rx-dx*offset,ty=ry-dy*offset;
        const ax=tx+dx*16,ay=ty+dy*16;
        line(dimGroup,ax,ay,rx,ry);
        for(const k of [-1,1])line(dimGroup,rx,ry,rx-5*dx+k*2*dy,ry-5*dy-k*2*dx);
        const node=text(dimGroup,tx,ty+4,value,'#85e2fb');
        labels.push({node,dimGroup,tx,ty,ax,ay,bx:rx,by:ry,width:value.length*3.6,uArc:a});
        const label=fmt(Math.abs(a.turn))+'°',lx=rx+dx*23,ly=ry+dy*23;
        labels.push({node:text(s,lx,ly+4,label,'#85e2fb'),tx:lx,ty:ly,width:label.length*3.6,
          angle:true,arcAngle:true,uArc:a});
      }
      if(ui.drawing)ends.forEach(([cx,cy],i)=>svg(s,'circle',{cx,cy,r:6,fill:i===side%2?'#ffbf6a':'#79daca',stroke:'#0b141d'}));
      let fontScale=1;
      // Sur les facettes serrées, la sélection est prioritaire. Le zoom
      // rétablit les autres cotes dès que leurs textes ne se recouvrent plus.
      const priority=label=>label.linked?4:label.selected?0:!label.item?1:label.angle?3:2;
      labels.sort((a,b)=>priority(a)-priority(b));
      function scaleDimensions(){
        fontScale=Math.min(1.3,s.viewBox.baseVal.width/340);
        const placed=[];
        for(const label of labels){
          const {node,dimGroup,tx,ty,width}=label;
          label.hidden=placed.some(l=>Math.abs(l.tx-tx)<(l.width+width+3)*fontScale&&Math.abs(l.ty-ty)<15*fontScale);
          (dimGroup||node).style.display=label.hidden?'none':'';
          if(label.hidden)continue;
          placed.push(label);
          node.setAttribute('transform','translate('+tx+' '+ty+') scale('+fontScale+') translate('+(-tx)+' '+(-ty)+')');
        }
        for(const dot of s.querySelectorAll('circle'))dot.setAttribute('r',6*fontScale);
      }
      scaleDimensions();
      new MutationObserver(scaleDimensions).observe(s,{attributes:true,attributeFilter:['viewBox']});
      const ghost=svg(s,'g',{'pointer-events':'none'});
      if(ui.fold<0)el(actions,'small','',ui.drawing?'Touchez pour prolonger le bout orange. Glissez ailleurs pour déplacer la vue.':'Touchez un pan pour le sélectionner. Double-tap sur une cote pour la modifier.');
      function editDimension(hit){
        const {item,who,i,angle}=hit;
        const initial=hit.arcAngle?Math.abs(hit.uArc.turn):hit.uArc?2*hit.uArc.outer:angle?180-Math.abs(item[1]):(item?item[0]:d.base[axis])-(hit.correction||0);
        const dialog=el(host,'dialog','be-dimension'),box=el(dialog,'form');
        const input=field(box,hit.arcAngle?'Angle total du croquage (°)':hit.uArc?'Diamètre extérieur (mm)':hit.exterior?'Droit jusqu’au croquage (mm)':angle?'Angle intérieur (°)':hit.tangent?'Droit entre tangences (mm)':item?'Longueur extérieure (mm)':'Base '+(axis?'Y':'X')+' (mm)',initial);
        input.inputMode='decimal';input.enterKeyHint='done';
        const error=el(box,'div','be-error'),buttons=row(box);
        button(buttons,'Annuler',()=>dialog.close());
        el(buttons,'button','primary','Valider').type='submit';
        function updated(value){
          if(hit.uArc){
            const a=hit.uArc,r=hit.arcAngle?a.radius:value/2-d.t;
            const turn=hit.arcAngle?Math.sign(a.turn)*value:a.turn;
            if(r<=g.radius)throw Error('Largeur insuffisante pour le rayon de pliage.');
            return BendGeo.croquage(d,a.who,a.from,r,turn,undefined,
              {before:a.before,after:a.after,replace:a.to-a.from+1});
          }
          const next=copy(d);
          if(angle)next.edges[who][i][1]=Math.sign(item[1])*(180-value);
          else if(item)next.edges[who][i][0]=value+(hit.correction||0);
          else next.base[axis]=value+(hit.correction||0);
          return next;
        }
        input.oninput=()=>{
          input.removeAttribute('aria-invalid');error.textContent='';ghost.replaceChildren();
          try{
            const value=number(input.value);
            if(value<=0||(angle&&(hit.arcAngle?value>180:value>=180)))return;
            const preview=BendGeo.sectionView(updated(value),axis);
            drawProfile(ghost,preview.outline,'#ffbf6a','#da873b65');
          }catch{} // Saisie en cours, contrôle complet à la sortie.
        };
        let outside=false;
        dialog.onpointerdown=e=>{outside=e.target===dialog;};
        dialog.onclick=e=>{
          if(!outside)return;
          if(e.target!==dialog)return;
          const r=dialog.getBoundingClientRect();
          if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.requestSubmit();
        };
        box.onsubmit=e=>{
          e.preventDefault();
          try{
            const value=input.readValue(angle ? .01 : .001,hit.arcAngle?180:angle?179.99:Infinity);
            if(value!==initial&&fmt(value)!==fmt(initial))commit(updated(value));
            dialog.close();
          }catch(err){error.textContent=err.message;input.focus();}
        };
        const position=()=>{
          if(!dialog.isConnected)return;
          const pt=new DOMPoint(hit.tx,hit.ty).matrixTransform(s.getScreenCTM());
          const w=dialog.offsetWidth,h=dialog.offsetHeight;
          dialog.style.left=Math.max(6,Math.min(innerWidth-w-6,pt.x-w/2))+'px';
          dialog.style.top=Math.max(6,Math.min((visualViewport?.height||innerHeight)-h-6,pt.y>h+24?pt.y-h-18:pt.y+18))+'px';
        };
        const observer=new ResizeObserver(position);
        observer.observe(dialog);observer.observe(s);
        dialog.onclose=()=>{observer.disconnect();ghost.replaceChildren();dialog.remove();};
        dialog.showModal();position();input.focus();input.select();
      }
      function dimensionAt(p){
        let best,score=Infinity;
        const k=s.getScreenCTM().a;
        for(const l of labels){
          if(l.hidden||l.linked)continue;
          let dist=Math.hypot(Math.max(0,Math.abs(p.x-l.tx)-l.width*fontScale),Math.max(0,Math.abs(p.y-l.ty)-5*fontScale));
          if(!l.angle){
            const dx=l.bx-l.ax,dy=l.by-l.ay;
            const t=Math.max(0,Math.min(1,((p.x-l.ax)*dx+(p.y-l.ay)*dy)/(dx*dx+dy*dy||1)));
            dist=Math.min(dist,Math.hypot(p.x-l.ax-t*dx,p.y-l.ay-t*dy));
          }
          if(dist*k<=10&&dist<score){score=dist;best=l;}
        }
        return best;
      }
      let lastTap;
      let start;
      const pos=e=>new DOMPoint(e.clientX,e.clientY).matrixTransform(s.getScreenCTM().inverse());
      const cancel=()=>{start=null;ghost.replaceChildren();};
      s.addEventListener('canceltrace',()=>{lastTap=null;cancel();});
      s.onpointercancel=cancel;
      s.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        const p=pos(e),dist=ends.map(([x,y])=>Math.hypot(p.x-x,p.y-y)*s.getScreenCTM().a);
        const end=Math.min(...dist)<15?Number(dist[1]<dist[0]):-1;
        start={p,end,who:end<0?side:first+end};
        s.setPointerCapture(e.pointerId);
      };
      function target(p){
        const who=start.who,[x,y]=ends[who%2],sign=who%2?1:-1;
        const prev=d.edges[who].reduce((a,item)=>a+item[1],0);
        const length=Math.round(Math.hypot(p.x-x,p.y-y)/scale);
        const angle=Math.atan2(y-p.y,sign*(p.x-x))*180/Math.PI;
        let turn=Math.round(((angle-prev)%360+540)%360-180);
        const snap=Math.round(turn/45)*45;
        if(Math.abs(snap-turn)<=6&&Math.abs(snap)<180&&snap)turn=snap;
        const rad=(prev+turn)*Math.PI/180;
        ghost.replaceChildren();
        line(ghost,x,y,x+sign*length*scale*Math.cos(rad),y-length*scale*Math.sin(rad),'#ffbf6a',3);
        text(ghost,Math.max(55,Math.min(285,p.x)),p.y-24,length+' mm · '+(180-Math.abs(turn))+'°','#ffbf6a');
        return [length,turn];
      }
      s.onpointermove=e=>{if(start&&ui.drawing&&start.end>=0)target(pos(e));};
      s.onpointerup=e=>{
        if(!start)return;
        const {who,p,end}=start,q=pos(e);
        const tap=Math.hypot(q.x-p.x,q.y-p.y)*s.getScreenCTM().a<9;
        if(ui.drawing&&tap&&end>=0){cancel();selectSide(who);return;}
        const hit=tap&&dimensionAt(p);
        if(hit){
          cancel();
          const now=performance.now();
          if(lastTap?.hit===hit&&now-lastTap.time<=450){
            lastTap=null;editDimension(hit);
          }else lastTap={hit,time:now};
          return;
        }
        lastTap=null;
        if(!ui.drawing){
          cancel();if(!tap)return;
          let closest,limit=15/s.getScreenCTM().a+d.t*scale/2;
          for(const seg of segments){
            const {x,y,u,v}=seg,dx=u-x,dy=v-y;
            const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.y-y)*dy)/(dx*dx+dy*dy||1)));
            const dist=Math.hypot(p.x-x-t*dx,p.y-y-t*dy);
            if(dist<limit){closest=seg;limit=dist;}
          }
          if(closest)pick(closest.who,closest.i);
          else if(ui.fold>=0)pick(side,-1);
          return;
        }
        const item=target(q);cancel();
        if(!item[0]||!item[1]||Math.abs(item[1])>=180){fail('Placez le point hors du prolongement du pan.');return;}
        change(next=>{ui.side=who;ui.fold=-1;next.edges[who].push(item);});
      };
      const idx=ui.fold,existing=idx!==-1;
      const [length,angle]=existing?edges[idx]:[40,90];
      function editCroquage(adding=false){
        const dialog=el(host,'dialog','be-croquage'),box=el(dialog,'form');
        el(box,'b','',adding?'Ajouter un croquage':group?'Modifier le croquage':'Transformer en croquage');
        const choices=row(box);
        const edge=field(choices,'Côté',String(side),[first,first+1].map(n=>[String(n),sides[n]]));
        edge.disabled=!adding;
        const sense=field(choices,'Sens',!adding&&angle<0?'-1':'1',[['1','Haut'],['-1','Bas']]);
        const arc=group&&!adding?group:null;
        const turn=arc?Math.abs(arc.turn):adding?90:Math.abs(angle);
        const preset=row(box),controls=row(box);
        const radius=field(controls,'R extérieur (mm)',arc?arc.radius+d.t:Math.max(g.radius+1,20)+d.t);
        const sweep=field(controls,'Angle total (°)',turn);
        button(preset,'90°',()=>setTurn(90));
        button(preset,'U · 180°',()=>setTurn(180));
        button(preset,'Angle libre',()=>{sweep.focus();sweep.select()});
        const spans=row(box);
        const before=field(spans,'Droit avant (mm)',0),after=field(spans,'Droit après (mm)',0);
        const back=a=>(g.radius+d.t)*Math.tan(Math.abs(a)*Math.PI/360);
        function lengths(){
          const who=Number(edge.value),items=d.edges[who],index=adding?items.length:arc?.from??idx;
          const previous=index?items[index-1]:d.edges[who^1][0];
          const prior=(index?previous[0]:d.base[axis])-back(previous?.[1]||0);
          const cut=adding?0:back(items[index][1]);
          before.value=fmt(prior-cut);
          const end=arc?.to??idx;
          after.value=fmt(adding?50:items[end][0]-back(items[end][1])-back(items[end+1]?.[1]||0));
        }
        lengths();
        const custom=field(row(box),'Longueurs','outer',[['outer','Conserver les cotes extérieures'],['direct','Saisir les deux droits']]);
        custom.parentNode.hidden=adding||!!arc;
        const counts=row(box);
        const pitch=field(counts,'Pas cible (mm)',d.t);
        const count=field(counts,'Nb de plis',arc?arc.to-arc.from+1:3);
        let manual=!!arc;
        for(const f of [radius,sweep,pitch,before,after])f.inputMode='decimal';
        count.inputMode='numeric';
        const preview=svg(box,'svg',{viewBox:'0 0 300 122',width:'100%','aria-label':'Profil du croquage'});
        const detail=el(box,'small'),error=el(box,'div','be-error');
        const buttons=row(box);
        button(buttons,'Annuler',()=>dialog.close());
        const apply=el(buttons,'button','primary',arc?'Modifier':'Créer le croquage');apply.type='submit';
        let next,timer;
        function setTurn(value){sweep.value=value;manual=false;update()}
        function update(){
          clearTimeout(timer);
          preview.replaceChildren();detail.textContent=error.textContent='';
          try{
            const a=number(sweep.value),who=Number(edge.value);
            const index=adding?d.edges[who].length:arc?.from??idx;
            if(a<=0||a>180)throw Error('Angle supérieur à 0° et jusqu’à 180°.');
            if(a===180)custom.value='direct';
            custom.disabled=a===180;
            const direct=adding||arc||custom.value==='direct';
            spans.hidden=!direct;
            const r=radius.readValue(.001)-d.t;
            if(r<=g.radius)throw Error("Rayon extérieur supérieur à "+fmt(g.radius+d.t)+" mm requis.");
            if(!manual)count.value=BendGeo.passCount(d,r,a,pitch.readValue(.001));
            const n=number(count.value);
            next=BendGeo.croquage(d,who,index,r,Number(sense.value)*a,n,direct?{
              before:before.readValue(.001),after:after.readValue(.001),replace:adding?0:arc?arc.to-arc.from+1:1
            }:null);
            const view=BendGeo.sectionView(next,axis),panels=view.panels[who%2];
            const active=panels.slice(index,index+n);
            const points=active.flatMap(p=>p.bend);
            const prev=index?panels[index-1].segment[0]:
              view.panels[1-who%2][0]?.bend[0]||view.ends[1-who%2];
            const path=[prev,...points,active.at(-1).segment[1]];
            const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
            const lo=Math.min(...xs),hi=Math.max(...xs),bot=Math.min(...ys),top=Math.max(...ys);
            const ratio=Math.min(260/(hi-lo||1),100/(top-bot||1));
            const map=([x,y])=>[150+(x-(hi+lo)/2)*ratio,61-(y-(bot+top)/2)*ratio];
            svg(preview,'polyline',{points:path.map(map).join(' '),fill:'none',stroke:'#79daca','stroke-width':2});
            for(const p of active){
              const [cx,cy]=map(p.bend[Math.floor(p.bend.length/2)]);
              svg(preview,'circle',{cx,cy,r:2.1,fill:'#ffbf6a'});
            }
            const lines=BendGeo.calculate(next).lines.filter(l=>l.side===who&&l.index>=index&&l.index<index+n);
            const mean=Math.abs(lines.at(-1).at-lines[0].at)/(n-1);
            detail.textContent='Séquence de '+n+' plis · Pas moyen '+mean.toFixed(3).replace('.',',')+' mm'+(a===180?' · Largeur extérieure '+fmt(2*(r+d.t))+' mm':'');
          }catch(err){
            next=null;error.textContent=err.message;
          }
          apply.disabled=!next;
        }
        box.oninput=e=>{
          if(e.target===edge)lengths();
          if(e.target===count)manual=true;
          else if([pitch,radius,sweep].includes(e.target))manual=false;
          clearTimeout(timer);next=null;apply.disabled=true;timer=setTimeout(update,120);
        };
        box.onsubmit=e=>{
          e.preventDefault();if(!next)update();if(!next)return;
          try{ui.side=Number(edge.value);ui.fold=-1;ui.drawing=false;commit(next);dialog.close();}
          catch(err){ui.fold=idx;error.textContent=err.message;}
        };
        dialog.onclose=()=>{clearTimeout(timer);dialog.remove();};
        dialog.showModal();update();
      }
      if(group){
        el(actions,'small','',sides[side]+' · R'+fmt(group.radius+d.t)+' · '+fmt(Math.abs(group.turn))+'°');
        button(actions,'Modifier le croquage',()=>editCroquage());
        const edit=row(form);
        button(edit,'Inverser',()=>change(next=>{
          for(const f of next.edges[side].slice(group.from,group.to+1))f[1]*=-1;
        }));
        button(edit,'Supprimer le croquage',()=>change(next=>{
          const {from,to}=group,len=to-from+1;
          const affected=(s,i)=>s===side&&i>=from&&i<=to;
          const move=(s,i)=>s===side&&i>to?i-len:i;
          for(const c of next.cuts||[])if(c.length>5){
            if(affected(c.at(-2),c.at(-1)))throw Error('Découpe sur le croquage à déplacer avant suppression.');
            c[c.length-1]=move(c.at(-2),c.at(-1));
          }
          next.projections=(next.projections||[]).filter(([s,i])=>!affected(s,i)).map(([s,i,...p])=>[s,move(s,i),...p]);
          const trims={};
          for(const [k,v] of Object.entries(next.trims||{})){
            const [s,i,e]=k.split('/').map(Number);
            if(!affected(s,i))trims[s===side?[s,move(s,i),e].join('/'):k]=v;
          }
          next.trims=trims;next.edges[side].splice(from,len);delete next.simOrder;ui.fold=-1;
        }),'danger');
        return;
      }
      if(!existing&&!ui.drawing)return;
      if(!existing){
        const b=row(form),l=field(b,'Ext. (mm)',length),a=field(b,'Angle int. (°)',180-Math.abs(angle));
        const direction=field(b,'Sens','1',[['1','Haut'],['-1','Bas']]);
        submit('Ajouter par cotes',next=>next.edges[side].push([l.readValue(.001),Number(direction.value)*(180-a.readValue(.01,179.99))]));
      }else{
        const hit=labels.find(h=>h.item&&h.who===side&&h.i===idx&&!h.angle);
        const dims=row(form);
        button(dims,fmt(length)+' mm',()=>editDimension(hit));
        button(dims,fmt(180-Math.abs(angle))+'°',()=>editDimension({...hit,angle:true}));
        const b=row(form);
        button(b,'Inverser',()=>change(next=>{for(const t of next.edges[side].slice(idx))t[1]*=-1;}));
        button(b,'Croquage',()=>editCroquage());
        el(actions,'small','',sides[side]+' · '+fmt(length)+' mm · '+fmt(180-Math.abs(angle))+'°');
        button(actions,'Supprimer le pli',()=>change(next=>{
          if(cuts.some(c=>c.length>5&&c[c.length-2]===side&&c[c.length-1]===idx))throw Error('Supprimez d’abord les découpes de cette aile.');
          next.edges[side].splice(idx,1);
          for(const c of next.cuts||[])if(c.length>5&&c[c.length-2]===side&&c[c.length-1]>idx)c[c.length-1]--;
          next.projections=(next.projections||[]).filter(([s,i])=>s!==side||i!==idx).map(([s,i,...p])=>[s,i-(s===side&&i>idx?1:0),...p]);
          const trims={};
          for(const [key,value] of Object.entries(next.trims||{})){
            const [s,i,end]=key.split('/').map(Number);
            if(s!==side)trims[key]=value;
            else if(i!==idx)trims[[s,i>idx?i-1:i,end].join('/')]=value;
          }
          next.trims=trims;ui.fold=-1;
        }),'danger');
      }
    } else if(ui.tab===2){
      const {s,k}=plan();
      const strip=el(form,'div','be-strip');
      function choose(kind,i){ui.kind=kind;ui.cut=i;rerender();}
      for(const [key,title] of [['circle','＋ Trou'],['rect','＋ Rectangle']])button(strip,title,()=>choose(key,-1),ui.cut===-1&&ui.kind===key?'on':'');
      cuts.forEach((cut,i)=>button(strip,(cut[0]==='circle'?'Ø ':'▭ ')+(i+1),()=>choose(cut[0],i),ui.cut===i?'on':''));
      const i=ui.cut,cut=cuts[i],circle=(cut?.[0]||ui.kind)==='circle';
      const b=row(form),x=field(b,'X (mm)',cut?.[1]??0),y=field(b,'Y (mm)',cut?.[2]??0);
      const c=row(form),dx=field(c,circle?'Diamètre (mm)':'Largeur ± (mm)',cut?(circle?cut[3]*2:cut[3]-cut[1]):circle?10:20);
      const dy=!circle&&field(c,'Hauteur ± (mm)',cut?cut[4]-cut[2]:20);
      const mark=svg(s,'circle',{cx:170,cy:80,r:4,fill:'#ffbf6a'});
      const target=field(form,'Face à découper','',[]);
      let chosen=cut?(cut.slice(circle?4:5).join(',')||'all'):'';
      target.onchange=()=>{chosen=target.value;};
      function shape(){
        const X=number(x.value),Y=number(y.value),L=number(dx.value),H=circle?1:number(dy.value);
        if(!L||!H||(circle&&L<0))throw Error('Dimension incorrecte.');
        return circle?['circle',X,Y,L/2]:['rect',X,Y,X+L,Y+H];
      }
      const update=()=>{
        try{
          const part=shape();
          mark.setAttribute('cx',170+k*part[1]);mark.setAttribute('cy',80-k*part[2]);
          const options=window.BendGeo.targets(d,part);
          target.replaceChildren();
          if(!options.length)el(target,'option','','Hors de la tôle').value='';
          if(options.length>1)el(target,'option','','Choisir la face…').value='';
          for(const [side,index] of options){
            el(target,'option','',side<0?'Fond':sides[side]+' · Pan '+(index+1)).value=[side,index].join(',');
          }
          if(options.length>1)el(target,'option','','Toutes les épaisseurs').value='all';
          if(chosen&&Array.from(target.options).some(o=>o.value===chosen))target.value=chosen;
        }catch(e){target.replaceChildren();}
      };
      for(const field of [x,y,dx,dy].filter(Boolean))field.addEventListener('input',update);
      update();
      s.onclick=e=>{
        const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(s.getScreenCTM().inverse());
        const snap=(n,size)=>[0,size/2,-size/2].find(a=>Math.abs(a-n)*k<5)??n;
        x.value=fmt(snap((pt.x-170)/k,w));y.value=fmt(snap((80-pt.y)/k,h));update();
      };
      el(form,'small','',circle?'Touchez le fond pour placer le centre.':'Touchez le fond pour placer le premier coin. Un signe − inverse la direction.');
      submit(cut?'Modifier la découpe':'Créer la découpe',next=>{
        const part=shape();
        update();
        if(!target.value)throw Error(target.options.length>1?'Choisissez une face à découper.':'La découpe doit toucher une face.');
        if(target.value!=='all')part.push(...target.value.split(',').map(Number));
        if(cut)next.cuts[i]=part;
        else (next.cuts??=[]).push(part);
      });
      if(cut)strip.before(button(form,circle?'Supprimer le trou':'Supprimer la découpe',()=>change(next=>{next.cuts.splice(i,1);ui.cut=-1;}),'danger'));
    } else {
      const corners={gap:1,relief:'none',size:3,depth:5,...d.corners};
      const gap=field(form,'Jeu entre ailes (mm)',corners.gap);
      const relief=field(form,'Dégagement',corners.relief,[['none','Aucun'],['round','Rond'],['slot','Fente']]);
      const size=field(form,'Diamètre ou largeur (mm)',corners.size);
      const depth=field(form,'Profondeur (mm)',corners.depth);
      const toggle=()=>{size.parentNode.hidden=relief.value==='none';depth.parentNode.hidden=relief.value!=='slot';};
      relief.onchange=toggle;toggle();
      live([gap,relief,size,depth],next=>{
        next.corners={gap:gap.readValue(.001,1000),size:size.readValue(.001,1000),depth:depth.readValue(.001,1000),relief:relief.value};
      });
    }
  }
  window.BendEditor={render,stop:root=>{const state=states.get(root);if(state)state.drawing=false;},reset:root=>states.delete(root)};
})();

