// Vue de côté dans le repère de la presse, avant recentrage du maillage 3D.
window.PressCut=(()=>{
  const byId=id=>document.getElementById(id);
  const stage=byId('stage'),svg=byId('pressCut'),toggle=byId('swapView'),warning=byId('edgeWarning');
  const main=()=>stage.classList.contains('cutMain');
  Touch2D.bind(svg,'press');
  function swap(){
    stage.classList.toggle('cutMain');
    toggle.firstElementChild.textContent=main()?'3D ↔':'2D ↔';
    toggle.setAttribute('aria-label',main()?'Afficher la simulation 3D':'Afficher la coupe 2D');
    BendView.resize();
  }
  toggle.onclick=swap;
  toggle.setAttribute('aria-label','Afficher la coupe 2D');
  function hide(){
    if(main())swap();
    stage.classList.remove('hasCut');
    toggle.hidden=warning.hidden=true;svg.setAttribute('hidden','');
  }
  // Intersection d'un plan X constant avec les triangles de la tôle.
  // Les peaux et chants peuvent appartenir à des maillages distincts.
  function slice(meshes,x,hits){
    const paths=['',''],links=new Map();
    // Même précision de raccord (0,0001 mm) sans convertir chaque sommet en texte.
    function vertex(y,z){
      const u=Math.round(10000*y),v=Math.round(-10000*z),key=u*100000000+v;
      let node=links.get(key);
      if(!node){
        node={y:u/10000,z:v/10000,edges:[]};
        links.set(key,node);
      }
      return node;
    }
    function add(a,b,red){
      const edge={a,b,red};
      a.edges.push(edge);b.edges.push(edge);
    }
    for(const m of meshes){
      if(m.tool)continue;
      const {xyz:v,indices:t}=m;
      const red=m.contact||hits.some(h=>[h.a,h.b].some(([s,i])=>s===m.side&&i===m.index));
      for(let j=0;j<t.length;j+=3){
        let first;
        for(let k=0;k<3;k++){
          const a=t[j+k]*3,b=t[j+(k+1)%3]*3;
          if((v[a]<x)===(v[b]<x))continue;
          const f=(x-v[a])/(v[b]-v[a]);
          const p=vertex(v[a+1]+f*(v[b+1]-v[a+1]),v[a+2]+f*(v[b+2]-v[a+2]));
          if(!first)first=p;
          else if(first!==p)add(first,p,red);
        }
      }
    }
    for(const start of links.values())for(let edge of start.edges){
      if(edge.used)continue;
      let p=start,path='M'+p.y+','+p.z,red=false;
      while(edge){
        edge.used=true;red||=edge.red;
        const prev=p;
        p=edge.a===p?edge.b:edge.a;
        if(p===start)break;
        edge=p.edges.find(e=>!e.used);
        if(edge){
          const q=edge.a===p?edge.b:edge.a;
          const dy=p.y-prev.y,dz=p.z-prev.z,uy=q.y-p.y,uz=q.z-p.z;
          if(dy*uy+dz*uz>0&&Math.abs(dy*uz-dz*uy)<.00025*(Math.abs(dy)+Math.abs(dz)+Math.abs(uy)+Math.abs(uz)))continue;
        }
        path+='L'+p.y+','+p.z;
      }
      if(p===start)paths[red?1:0]+=path+'Z';
      else paths.push(path);
    }
    return paths;
  }
  let lastGeometry,passes;
  function show(frame,g,id,hits){
    if(!frame?.station||frame.error){hide();return}
    stage.classList.add('hasCut');
    if(toggle.hidden){svg.removeAttribute('hidden');toggle.hidden=false}
    const {v,station,dieAngle,meshes}=frame;
    if(lastGeometry!==g){
      lastGeometry=g;passes=new Set();
      for(const a of BendGeo.passGroups(g))for(let i=a.start;i<a.end;i++)passes.add(i);
      Touch2D.reset('press');
    }
    // Table LVD reprise du PC. Les entreplis du croquage ne sont pas des bords libres.
    const min=dieAngle===78?({16:13,20:16,24:19})[v]:undefined;
    const short=i=>min&&!passes.has(i)&&Math.round(g.lines[i].length*1000)<min*1000;
    const steps=byId('steps');
    if(steps.dataset.limit!==String(min)){
      steps.dataset.limit=String(min);
      for(const el of steps.children)el.classList.toggle('shortEdge',!!short(Number(el.dataset.source)));
    }
    warning.hidden=!short(id);
    if(!warning.hidden)warning.textContent='Pli '+(id+1)+' · Retour trop court · '+Number(g.lines[id].length.toFixed(3)).toLocaleString('fr-FR')+' mm / mini '+min+' mm en V'+v;
    const x=station.x+(frame.support?.x||0);
    const paths=slice(meshes,x,hits);
    const scale=100/Math.max(52,v*4.5);
    let html='<g transform="scale('+scale+')">';
    for(const m of meshes){
      if(!['die','punch','holder','frame'].includes(m.tool))continue;
      const a=m.xyz,n=m.sectionCount*3;
      if(x<a[0]||x>a[n])continue;
      let path='';
      for(let j=0;j<n;j+=3)path+=(j?'L':'M')+a[j+1]+','+(-a[j+2]);
      const color=m.contact?'#ff5252':({die:'#28ab91',punch:'#f4a647',holder:'#b87637',frame:'#567184'})[m.tool];
      html+='<path d="'+path+'Z" fill="'+color+'" stroke="#0c2531" stroke-width=".18"/>';
    }
    for(let i=0;i<paths.length;i++)if(paths[i]){
      const color=i===1?'#ff5353':'#ecf8ff';
      html+='<path d="'+paths[i]+'" fill="'+(i>1?'none':color)+'" fill-rule="evenodd" stroke="'+color+'" stroke-width=".06"/>';
    }
    svg.innerHTML=html+'</g>';
  }
  return {show,hide,main,swap};
})();
