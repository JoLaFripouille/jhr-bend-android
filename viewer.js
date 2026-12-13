(() => {
  const post=data=>window.ReactNativeWebView?.postMessage(JSON.stringify(data));
  const host=document.getElementById?.('stage')||document.body;
  const size=()=>[host.clientWidth||innerWidth||1,host.clientHeight||innerHeight||1];
  let renderer;
  try {
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
    host.appendChild(renderer.domElement);
  } catch(e) { post({error:'WebGL indisponible sur cet appareil.'}); return; }
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,100);
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group, new THREE.HemisphereLight(0xe4f6ff,0xa0b1bc,1.8));
  for (const [x,y,z,power,color] of [[4,7,5,2.1,0xfff0cf],[-4,3,-2,2,0xa9d9ff],[2,-3,3,1,0xffffff]]) {
    const light=new THREE.DirectionalLight(color,power);
    light.position.set(x,y,z); scene.add(light);
  }
  const steel=new THREE.MeshStandardMaterial({color:0xb1ccdd,metalness:.26,roughness:.36,side:THREE.DoubleSide});
  const edge=new THREE.LineBasicMaterial({color:0x233d50});
  let fixed=null,zoom=1,panX=0,panY=0,scheduled=false,frame=1;
  function paint() {
    scheduled=false;
    const [w,h]=size(),z=frame/zoom;
    const x=z*Math.max(1,w/h),y=z*Math.max(1,h/w);
    camera.left=-x; camera.right=x; camera.top=y; camera.bottom=-y;
    camera.position.set(-2*panX*x/w,2*panY*y/h,5);
    camera.updateProjectionMatrix();

    renderer.render(scene,camera);
  }
  function draw(){ if(!scheduled){scheduled=true;requestAnimationFrame(paint);} }
  function resize(){ renderer.setSize(...size());draw(); }
  if(window.ResizeObserver)new ResizeObserver(resize).observe(host);
  addEventListener('resize',resize);
  function reset(){
    group.rotation.set(.36,-.44,0,'XYZ');zoom=1;panX=panY=0;draw();
  }
  function display({meshes,dims,center,triangles,target},sheet=false,fit=true,focus=null,hits=[]) {
    if(target){
      if(fit||!fixed||document.getElementById('follow').classList.contains('on'))fixed=target;
      ({center,dims}=fixed);
    }else fixed=null;
    const parts=[];
    for (const m of meshes) {
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.BufferAttribute(m.xyz,3));
      g.setIndex(new THREE.BufferAttribute(m.indices,1));
      g.computeVertexNormals();
      g.translate(...center.map(n=>-n));
      const body=new THREE.Mesh(g,steel);
      body.userData={side:m.side,index:m.index};
      if(m.contact)body.material=tools.contact;
      else if(m.tool)body.material=tools[m.tool]||steel;
      else if(hits.some(h=>[h.a,h.b].some(([side,index])=>side===m.side&&index===m.index)))body.material=tools.contact;
      else if(focus && m.side===focus.side && m.index===focus.index)body.material=highlight;
      parts.push(body);
      if(triangles<80000) parts.push(new THREE.LineSegments(new THREE.EdgesGeometry(g,22),edge));
    }
    for (const item of group.children) item.geometry.dispose();
    group.clear(); group.add(...parts);
    const longest=dims.indexOf(Math.max(...dims));
    for (const part of parts) {
      if(sheet)part.rotation.x=-Math.PI/2;
      else if(longest===2) part.rotation.y=Math.PI/2;
      else if(longest===1) part.rotation.z=-Math.PI/2;
    }
    group.scale.setScalar(2/Math.hypot(...dims)); frame=1.09;
    if(fit)reset();else draw();
    if(!sheet)post({dims,triangles,meshes:meshes.length});
  }
  const highlight=new THREE.MeshStandardMaterial({color:0xffae51,side:THREE.DoubleSide});
  const tools=Object.fromEntries(Object.entries({die:0x249379,punch:0xcb7738,holder:0xcb7738,gauge:0x9cafbe,frame:0x50687f,contact:0xf33531}).map(([name,color])=>[name,new THREE.MeshStandardMaterial({color,side:THREE.DoubleSide})]));
  window.BendView={show:(model,fit,focus,hits)=>display(model,true,fit,focus,hits),reset,
    center(){panX=panY=0;draw();},
    top(){group.rotation.set(Math.PI/2,0,0);panX=panY=0;zoom=1;draw();},
    side(sign){group.rotation.set(0,-sign*Math.PI/2,0);panX=panY=0;draw();},
    front(){group.rotation.set(0,0,0);panX=panY=0;zoom=1;draw();},
    iso(){reset();group.rotation.x=.68;draw();}};
  let worker=null, timeout, chunks=[];
  function finish(msg) {
    clearTimeout(timeout);
    if(worker) worker.terminate();
    worker=null;
    if(msg) post({error:msg});
  }
  function parse() {
    const content=atob(chunks.join(''));chunks=[];
    const bytes=new Uint8Array(content.length);
    for(let i=0;i<bytes.length;i++) bytes[i]=content.charCodeAt(i);
    const url=URL.createObjectURL(new Blob([window.engineSource],{type:'text/javascript'}));
    try {worker=new Worker(url);} finally {URL.revokeObjectURL(url);}
    worker.onerror=()=>finish('Le moteur 3D local n’a pas pu lire ce fichier.');
    worker.onmessage=({data})=>{
      finish();
      if(data.error) post({error:data.error});
      else try {display(data);} catch(e){post({error:'Affichage de la pièce impossible.'});}
    };
    timeout=setTimeout(()=>finish('Temps de lecture dépassé. Choisis une seule pièce.'),60000);
    worker.postMessage({wasm:window.wasmBase64,file:bytes.buffer},[bytes.buffer]);
  }
  function receive(event){
    try {
      const command=JSON.parse(event.data);
      if(command.reset) reset();
      if(command.start){finish();chunks=[];}
      if(command.chunk) chunks.push(command.chunk);
      if(command.end)parse();
    } catch(e){ finish('Échec de la transmission locale du STEP.'); }
  }
  document.addEventListener('message',receive);
  let last;
  function points(ev){
    const t=ev.touches,a=t[0],b=t[1]||a;
    return a ? {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
      d:Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY),n:t.length}:null;
  }
  const canvas=renderer.domElement;
  for(const name of ['touchstart','touchend','touchcancel'])canvas.addEventListener(name,ev=>{last=points(ev);});
  canvas.addEventListener('touchmove',ev=>{
    ev.preventDefault();
    const p=points(ev);
    if(p && last && p.n===last.n){
      const dx=p.x-last.x,dy=p.y-last.y;
      if(p.n===2&&Math.hypot(dx,dy)>Math.abs(p.d-last.d)*.6&&Math.hypot(dx,dy)>1)
        document.getElementById('follow')?.classList.remove('on');
      if(p.n===1){
        const turn=new THREE.Quaternion().setFromEuler(new THREE.Euler(dy*.006,dx*.006,0,'XYZ'));
        group.quaternion.premultiply(turn).normalize();
      }
      else if(last.d>1){
        const prev=zoom;
        zoom=Math.max(.15,Math.min(80,zoom*p.d/last.d));
        const box=canvas.getBoundingClientRect(),cx=box.left+box.width/2,cy=box.top+box.height/2;
        panX=p.x-cx-(last.x-cx-panX)*zoom/prev;
        panY=p.y-cy-(last.y-cy-panY)*zoom/prev;
      }
      draw();
    }
    last=p;
  },{passive:false});
  resize();reset();post({ready:true});
})();
