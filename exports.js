// Plans de pliage A3 et contours de découpe. Toutes les coordonnées sont en mm.
(function(root) {
  'use strict';
  function valid(g) {
    for(const poly of [g.contour,...g.holes]) {
      if(poly.length<3 || poly.some(p=>!Number.isFinite(p[0]) || !Number.isFinite(p[1]))) throw Error("Contour de découpe invalide.");
    }
  }
  const spans=l=>l.segments || [[l.a,l.b]];
  const fmt=v=>String(Number(v.toFixed(2))).replace('.',',');
  // Chercher le bout de la partie droite de l'entaille, avant le congé.
  function setback(ring,corner,sign,axis) {
    const j=1-axis,n=ring.length;
    const depth=i=>(corner[axis]-ring[i][axis])*sign[axis];
    const width=i=>(corner[j]-ring[i][j])*sign[j];
    let start,step;
    for(let i=0;i<n;i++){
      const k=(i+1)%n;
      if(width(i)>1e-5||width(k)>1e-5)continue;
      const near=depth(i)<depth(k)?i:k;
      if(start===undefined||depth(near)<depth(start)){
        start=near;step=near===i?-1:1;
      }
    }
    if(start===undefined)return 0;
    const value=depth(start);
    for(let i=start,count=0;count<n;count++){
      const k=(i+step+n)%n;
      if(width(k)<=width(i)||depth(k)>depth(i)+1e-5)break;
      if(Math.abs(depth(k)-depth(i))<1e-5){
        const radius=value-depth(i);
        if(count<2)break;
        for(let l=start;l!==k;l=(l+n+step)%n) {
          if(Math.abs(Math.hypot(depth(l)-value,width(l)-radius)-radius)>.001)return value;
        }
        return depth(i);
      }
      i=k;
    }
    return value;
  }
  function dxf(d,g) {
    valid(g);
    if(g.approximateCuts) throw Error("Découpe non reproduite fidèlement. Vérifie le développé sur ordinateur avant l’export DXF.");
    const tags=[];
    const put=(...args)=>tags.push(...args);
    const section=name=>put(0,'SECTION',2,name);
    const end=()=>put(0,'ENDSEC');
    const mm=x=>{
      if(!Number.isFinite(x)) throw Error('Coordonnée DXF incorrecte.');
      return +x.toFixed(6);
    };
    section('HEADER');
    put(9,'$ACADVER',1,'AC1015',9,'$INSUNITS',70,4,9,'$MEASUREMENT',70,1);
    end();
    section('TABLES');
    put(0,'TABLE',2,'LTYPE',5,1,100,'AcDbSymbolTable',70,1);
    put(0,'LTYPE',5,2,330,1,100,'AcDbSymbolTableRecord',100,'AcDbLinetypeTableRecord',
        2,'CONTINUOUS',70,0,3,'Solid',72,65,73,0,40,0,0,'ENDTAB');
    put(0,'TABLE',2,'LAYER',5,3,100,'AcDbSymbolTable',70,4);
    ['0','DECOUPE','PLI_HAUT','PLI_BAS'].forEach((name,i)=>{
      put(0,'LAYER',5,i+4,330,3,100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',
          2,name,70,0,62,[7,7,5,1][i],6,'CONTINUOUS');
    });
    put(0,'ENDTAB');
    end();
    section('ENTITIES');
    let handle=256;
    function entity(type,layer,subclass) {
      put(0,type,5,(handle++).toString(16).toUpperCase(),100,'AcDbEntity',8,layer,100,subclass);
    }
    for(const poly of [g.contour,...g.holes]) {
      entity('LWPOLYLINE','DECOUPE','AcDbPolyline');
      put(90,poly.length,70,1);
      for(const [x,y] of poly)put(10,mm(x),20,mm(y));
    }
    for(const l of g.lines) for(const [a,b] of spans(l)) {
      entity('LINE',l.turn>0?'PLI_HAUT':'PLI_BAS','AcDbLine');
      put(10,mm(a[0]),20,mm(a[1]),30,0,11,mm(b[0]),21,mm(b[1]),31,0);
    }
    end();
    put(0,'EOF');
    return btoa(tags.join('\r\n')+'\r\n');
  }

  function projection(points,cx,cy,w,h,standard=true,manual=0) {
    let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
    for(const p of points) {
      x=Math.min(x,p[0]);y=Math.min(y,p[1]);X=Math.max(X,p[0]);Y=Math.max(Y,p[1]);
    }
    const ratio=Math.max((X-x)/w,(Y-y)/h,.001);
    const scale=manual||(standard?([.2,.5,1,2,2.5,4,5,10,20,25,40,50,100].find(v=>v>=ratio)||Math.ceil(ratio)):ratio);
    const map=([a,b])=>[cx+(a-(x+X)/2)/scale,cy-(b-(y+Y)/2)/scale];
    return {map,scale,box:[...map([x,Y]),...map([X,y])]};
  }
  // Même repère, emprise et éclairage que sheet_iso.py. Toutes les
  // coordonnées de l'image sont en pixels jusqu'à son placement sur l'A3.
  const views={'Avant droit':[.48,-1,.55],'Avant gauche':[-.48,-1,.55],
    'Arrière droit':[.48,1,.55],'Arrière gauche':[-.48,1,.55],
    Face:[0,-1,0],Dos:[0,1,0],Gauche:[-1,0,0],Droite:[1,0,0]};
  let lastImage;
  function iso(doc,d,layout,g) {
    const key=JSON.stringify([layout.orientation,layout.rotation]);
    const place=({png,width,height})=>{
      const mm=Math.min(132/width,77/height),w=width*mm,h=height*mm;
      doc.addImage(png,'PNG',341-w/2,60.5-h/2,w,h);
    };
    if(lastImage?.g===g&&lastImage.key===key)return place(lastImage);
    const {meshes,dims}=root.BendGeo.mesh(d,1);
    const unit=([x,y,z])=>{const len=Math.hypot(x,y,z)||1;return [x/len,y/len,z/len]};
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
    const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
    const yaw=(37+layout.rotation)*Math.PI/180;
    const eye=unit(Number.isFinite(layout.rotation)?[Math.sin(yaw),-Math.cos(yaw),.75]:
      Object.hasOwn(views,layout.orientation)?views[layout.orientation]:dims[0]>=dims[1]?[.48,-1,1]:[1,.48,1]);
    const right=unit(cross([0,0,1],eye)),up=cross(eye,right);
    const pts=[],faces=[],edges=new Map(),vertices=new Map();
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const {xyz,indices} of meshes){
      // Les pans et les rayons ont des indices distincts sur leur tangence.
      const ids=[];
      for(let j=0;j<xyz.length;j+=3){
        const p=[xyz[j],xyz[j+1],xyz[j+2]];
        const k=p.map(v=>Math.round(v*1e5)).join(',');
        if(!vertices.has(k)){
          const x=dot(p,right),y=dot(p,up);
          x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
          vertices.set(k,pts.length);
          pts.push([x,y,dot(p,eye)]);
        }
        ids.push(vertices.get(k));
      }
      for(let j=0;j<indices.length;j+=3){
        const i=ids[indices[j]],k=ids[indices[j+1]],l=ids[indices[j+2]];
        const a=pts[i],b=pts[k],c=pts[l];
        const normal=unit(cross(sub(b,a),sub(c,a)));
        if(!normal.some(Boolean))continue;
        if(Math.abs(normal[2])>1e-8)faces.push([a,b,c,normal]);
        for(const [m,n] of [[i,k],[k,l],[l,i]]){
          const id=Math.min(m,n)+':'+Math.max(m,n),edge=edges.get(id);
          if(edge)edge.visible=dot(normal,edge.normal)<Math.cos(25*Math.PI/180);
          else edges.set(id,{a:pts[m],b:pts[n],normal,visible:true});
        }
      }
    }
    const scale=Math.min(2200/(x1-x0),1650/(y1-y0));
    if(!Number.isFinite(scale))throw Error('Projection de la tôle impossible.');
    const width=Math.ceil((x1-x0)*scale)+36,height=Math.ceil((y1-y0)*scale)+36;
    for(const p of pts){
      p[0]=(p[0]-(x0+x1)/2)*scale+(width-1)/2;
      p[1]=((y0+y1)/2-p[1])*scale+(height-1)/2;
      p[2]*=scale;
    }
    const depth=new Float32Array(width*height).fill(-Infinity);
    const data=new Uint8ClampedArray(width*height*4);
    const lights=[[unit([-.85,.65,1]),.83],[unit([1,0,1]),.42]];
    // Balayer seulement les pixels couverts. Les triangles près des trous
    // peuvent être très fins et occuper une grande boîte englobante.
    function raster(a,b,c,r,g,blue){
      if(a[1]>b[1])[a,b]=[b,a];
      if(a[1]>c[1])[a,c]=[c,a];
      if(b[1]>c[1])[b,c]=[c,b];
      const den=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      if(Math.abs(den)<1e-8)return;
      const dz=((b[2]-a[2])*(c[1]-a[1])-(b[1]-a[1])*(c[2]-a[2]))/den;
      for(let j=Math.ceil(a[1]);j<=c[1];j++){
        const k=(j-a[1])/(c[1]-a[1]);
        const x=a[0]+(c[0]-a[0])*k,za=a[2]+(c[2]-a[2])*k;
        const p=j<b[1]?a:c;
        const u=p[1]===b[1]?b[0]:p[0]+(b[0]-p[0])*(j-p[1])/(b[1]-p[1]);
        const left=Math.ceil(Math.min(x,u)-1e-7),right=Math.floor(Math.max(x,u)+1e-7);
        for(let i=left;i<=right;i++){
          const idx=j*width+i,z=za+(i-x)*dz;
          if(z<=depth[idx])continue;
          depth[idx]=z;
          const off=idx*4;
          data[off]=r;data[off+1]=g;data[off+2]=blue;data[off+3]=255;
        }
      }
    }
    for(const [a,b,c,normal] of faces){
      const n=normal[2]<0?normal.map(v=>-v):normal;
      let diffuse=.38,specular=0;
      for(const [light,power] of lights){
        const cos=Math.max(0,dot(n,light));
        diffuse+=.68*power*cos;
        specular+=.17*power*Math.pow(Math.max(0,2*cos*n[2]-light[2]),24);
      }
      const [r,g,bv]=[.65,.76,.86].map(color=>Math.round(255*(diffuse*color+specular)));
      raster(a,b,c,r,g,bv);
    }
    // Arêtes franches et bords libres, décalés vers l’œil de 0,65 pixel.
    // Balayer l'axe dominant évite de visiter tout le rectangle des diagonales.
    for(const {a,b,visible} of edges.values()){
      if(!visible)continue;
      const [dx,dy,dz]=sub(b,a),len2=dx*dx+dy*dy;
      if(len2<1e-8)continue;
      const axis=Number(Math.abs(dy)>Math.abs(dx)),other=1-axis;
      const lo=Math.floor(Math.min(a[axis],b[axis]))-1,hi=Math.ceil(Math.max(a[axis],b[axis]))+1;
      for(let i=lo;i<=hi;i++){
        const t=Math.max(0,Math.min(1,(i-a[axis])/(b[axis]-a[axis])));
        const middle=Math.round(a[other]+t*(b[other]-a[other]));
        for(let j=middle-2;j<=middle+2;j++){
          const x=axis?j:i,y=axis?i:j,idx=y*width+x;
          const s=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/len2));
          if(a[2]+s*dz+.65<depth[idx])continue;
          const coverage=Math.min(1,1.5-Math.hypot(x-a[0]-s*dx,y-a[1]-s*dy));
          if(coverage<=0)continue;
          const p=idx*4,alpha=coverage+(1-coverage)*data[p+3]/255;
          const weight=coverage/alpha;
          data[p]+=(28-data[p])*weight;data[p+1]+=(54-data[p+1])*weight;
          data[p+2]+=(79-data[p+2])*weight;data[p+3]=alpha*255;
        }
      }
    }
    let png;
    if(typeof document!=='undefined'){
      const canvas=document.createElement('canvas');
      canvas.width=width;canvas.height=height;
      canvas.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
      png=canvas.toDataURL('image/png');
      canvas.width=canvas.height=0;
    }else{
      const bytes=require('fast-png').encode({data,width,height,channels:4});
      png='data:image/png;base64,'+Buffer.from(bytes).toString('base64');
    }
    lastImage={g,key,png,width,height};
    place(lastImage);
  }

  // Le fichier PC exprime les positions en mm vers le haut et les échelles
  // sous forme de rapports. Dans l'éditeur tactile, Y croît vers le bas.
  const keys=['flat','x','y','iso','table'];
  function offsets(source){
    const out={};
    for(const k of keys){
      const xy=source?.[k];
      if(Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite))out[k]=[xy[0],-xy[1]];
    }
    return out;
  }
  function invert(source){
    const out={};
    for(const k of ['flat','x','y']){
      const s=source?.[k];
      if(Number.isFinite(s)&&s>0)out[k]=1/s;
    }
    return out;
  }
  function readLayout(saved={}){
    return {...(saved?.sections2d?{sections2d:saved.sections2d}:{}),offsets:offsets(saved),titles:offsets(saved?.titles),scales:invert(saved?.scales),
      orientation:saved?.orientation||'Automatique',revision:saved?.revision||'A'};
  }
  function saveLayout(layout){
    return {...(layout.sections2d?{sections2d:layout.sections2d}:{}),...offsets(layout.offsets),titles:offsets(layout.titles),scales:invert(layout.scales),
      orientation:layout.orientation||'Automatique',revision:layout.revision||'A'};
  }

  // Un tracé unique pour l'aperçu et le PDF. On applique ici la translation
  // de chaque vue et on mesure ses limites, y compris les textes et flèches.
  function drawing(pdf,layout,preview){
    let turns=0,px,py,group,dx=0,dy=0,weight,size,lineWidth=.2,stroke,fill,color,dash='',path='';
    const fragments=[],boxes={},titles={};
    const emit=s=>{if(preview)fragments.push(s)};
    const rgb=c=>'rgb('+(c.length===1?[c[0],c[0],c[0]]:c).join(',')+')';
    const style=filled=>' stroke="'+stroke+'" stroke-width="'+lineWidth+'" fill="'+(filled?fill:'none')+'"'+dash;
    const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    function point(x,y,w=0,h=0){
      for(let i=0;i<turns;i++){
        [x,y]=[px-(y-py),py+(x-px)];
        [w,h]=[h,w];
      }
      x+=dx;y+=dy;
      if(group&&preview){
        const b=boxes[group]??=[Infinity,Infinity,-Infinity,-Infinity];
        b[0]=Math.min(b[0],x-w);b[1]=Math.min(b[1],y-h);
        b[2]=Math.max(b[2],x+w);b[3]=Math.max(b[3],y+h);
      }
      return [x,y];
    }
    const doc={
      pivot(x,y,n){px=x;py=y;turns=n},
      group(key,draw){
        if(layout.sections2d?.[key]?.hidden)return;
        group=key;
        [dx,dy]=layout.offsets?.[key]||[0,0];
        emit('<g id="view-'+key+'">');
        draw();
        emit('</g>');
        group=null;turns=dx=dy=0;
      },
      title(x,y,draw){
        const [u,v]=layout.titles?.[group]||[0,0];
        emit('<g id="title-'+group+'">');
        const half=draw(x+u,y+v);
        const [X,Y]=point(x+u,y+v,half+1,3);
        titles[group]=[X-half-1,Y-3,2*half+2,6];
        emit('</g>');
      },
      setFont(font,bold){if(root.planFont){weight='italic';pdf.setFont('JHRPlan','italic')}else{weight=bold;pdf.setFont(font,bold)}return this},
      setFontSize(pt){size=pt*25.4/72;pdf.setFontSize(pt);return this},
      getTextWidth(s){return pdf.getTextWidth(s)},
      setLineWidth(w){lineWidth=w;if(!preview)pdf.setLineWidth(w);return this},
      setDrawColor(...c){stroke=rgb(c);if(!preview)pdf.setDrawColor(...c);return this},
      setFillColor(...c){fill=rgb(c);if(!preview)pdf.setFillColor(...c);return this},
      setTextColor(...c){color=rgb(c);if(!preview)pdf.setTextColor(...c);return this},
      setLineDashPattern(arr,phase){
        dash=arr.length?' stroke-dasharray="'+arr.join(' ')+'"':'';
        if(!preview)pdf.setLineDashPattern(arr,phase);
        return this;
      },
      line(x,y,u,v){
        const a=point(x,y),b=point(u,v);
        if(preview)emit('<path d="M'+a+'L'+b+'"'+style(false)+'/>');
        else pdf.line(...a,...b);
        return this;
      },
      moveTo(x,y){const a=point(x,y);if(preview)path='M'+a;else pdf.moveTo(...a)},
      lineTo(x,y){const a=point(x,y);if(preview)path+='L'+a;else pdf.lineTo(...a)},
      close(){if(preview)path+='Z';else pdf.close()},
      fill(){if(preview)emit('<path d="'+path+'" fill="'+fill+'"/>');else pdf.fill()},
      fillStroke(){if(preview)emit('<path d="'+path+'"'+style(true)+'/>');else pdf.fillStroke()},
      stroke(){if(preview)emit('<path d="'+path+'"'+style(false)+'/>');else pdf.stroke()},
      circle(x,y,r,mode){
        const [X,Y]=point(x,y,r,r);
        if(preview)emit('<circle cx="'+X+'" cy="'+Y+'" r="'+r+'"'+style(mode)+'/>');
        else pdf.circle(X,Y,r,mode);
      },
      rect(x,y,w,h,mode){
        const [X,Y]=point(x,y);point(x+w,y+h);
        if(preview)emit('<rect x="'+X+'" y="'+Y+'" width="'+w+'" height="'+h+'"'+style(mode)+'/>');
        else pdf.rect(X,Y,w,h,mode);
      },
      text(s,x,y,options){
        const center=options.align==='center',w=pdf.getTextWidth(s);
        let angle=90*turns-(options.angle||0);
        const a=angle*Math.PI/180;
        if(preview)point(x+(center?0:w/2*Math.cos(a)),y+(center?0:w/2*Math.sin(a)),
          Math.abs(w/2*Math.cos(a))+size,Math.abs(w/2*Math.sin(a))+size);
        let [X,Y]=point(x,y);
        if(group==='x'||group==='y'){
          const theta=angle*Math.PI/180;
          angle=((angle+90.00001)%180+180)%180-90.00001;
          if(!center&&Math.cos(theta-angle*Math.PI/180)<0){
            X+=w*Math.cos(theta)+.68*size*Math.sin(theta);
            Y+=w*Math.sin(theta)-.68*size*Math.cos(theta);
          }
        }
        if(!preview){pdf.text(s,X,Y,{...options,angle:-angle});return}
        emit('<text transform="translate('+X+' '+Y+') rotate('+angle+')" font-size="'+size+'" fill="'+color+'" font-weight="'+(weight.includes('bold')?'bold':'normal')+'" font-style="'+(weight.includes('italic')?'italic':'normal')+'" xml:space="preserve"'+
          (center?' text-anchor="middle" dominant-baseline="central"':'')+'>'+escape(s)+'</text>');
      },
      addImage(img,type,x,y,w,h){
        const [X,Y]=point(x,y);point(x+w,y+h);
        if(!preview)pdf.addImage(img,type,X,Y,w,h);
        else emit('<image href="'+img+'" x="'+X+'" y="'+Y+'" width="'+w+'" height="'+h+'"/>');
      },
      result(){
        for(const [k,[x,y,r,b]] of Object.entries(boxes))boxes[k]=[x-1,y-1,r-x+2,b-y+2];
        const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" font-family="'+(root.planFont?'JHRPlan':'Helvetica,Arial,sans-serif')+'" >'+fragments.join('')+'</svg>';
        return {svg,boxes,titles};
      }
    };
    return doc;
  }
  function render(d,g,layout=readLayout(d.print_layout),preview=false,index=0) {
    valid(g);
    const file=new root.jspdf.jsPDF({unit:'mm',format:'a3',orientation:'landscape',compress:true,precision:4});
    if(root.planFont){
      file.addFileToVFS('ISOCPEURItalic.ttf',root.planFont);
      file.addFont('ISOCPEURItalic.ttf','JHRPlan','italic');
      file.setFont('JHRPlan','italic');
    }
    const doc=drawing(file,layout,preview),scales={},breaks={};
    const rep=d.rep||'Tôle';
    const ink=[0,0,0],blue=[5,79,201],red=[201,19,23];
    const label=(x,y,text,size=9,bold=false,max=110)=>{
      const s=String(text).replace(/[\r\n]+/g,' ');
      doc.setFont('helvetica',bold?'bold':'normal').setFontSize(size);
      doc.setFontSize(Math.min(size,size*max/Math.max(.01,doc.getTextWidth(s))));
      doc.text(s,x,y,{align:'center',baseline:'middle'});
    };
    const ratioText=scale=>scale<=1?fmt(1/scale)+':1':'1:'+fmt(scale);
    const title=(x,y,text)=>doc.title(x,y,(x,y)=>{
      lettering(x,297-y,text,3.6,130,'bold');
      const half=doc.getTextWidth(text)/2;
      doc.setLineWidth(.18).line(x-half,y+2.1,x+half,y+2.1);
      return half;
    });
    const arrow=(x,y,ux,uy)=>{
      for(const s of [-1,1]) doc.line(x,y,x+ux*1.7-s*uy*.46,y+uy*1.7+s*ux*.46);
    };
    const dimension=(a,b,value,distance)=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],size=Math.hypot(dx,dy);
      if(size<.01)return;
      const ux=dx/size,uy=dy/size,ox=-distance*uy,oy=distance*ux;
      const x=a[0]+ox,y=a[1]+oy,X=b[0]+ox,Y=b[1]+oy;
      doc.setLineWidth(.15).line(...a,x,y).line(...b,X,Y).line(x,y,X,Y);
      arrow(x,y,ux,uy);arrow(X,Y,-ux,-uy);
      let angle=-Math.atan2(dy,dx)*180/Math.PI;
      if(angle>90)angle-=180;
      if(angle<= -90)angle+=180;
      const s=fmt(value);
      doc.setFont('helvetica','normal').setFontSize(8);
      const extra=size<doc.getTextWidth(s)+3?size/2+doc.getTextWidth(s)/2+1:0;
      const rad=angle*Math.PI/180,half=doc.getTextWidth(s)/2;
      doc.text(s,(x+X)/2+ox*2.15/Math.abs(distance)+extra*ux-half*Math.cos(rad)+Math.sin(rad),
               (y+Y)/2+oy*2.15/Math.abs(distance)+extra*uy+half*Math.sin(rad)+Math.cos(rad),{angle});
    };
    function path(points,map,closed) {
      const first=map(points[0]);
      doc.moveTo(...first);
      for(const pt of points.slice(1))doc.lineTo(...map(pt));
      if(closed)doc.close();
      doc.stroke();
    }
    const seq=new Map();
    for(const group of root.BendGeo.passGroups(g)){
      group.measures.forEach((value,i)=>seq.set(group.start+i,{...value,start:group.start,end:group.end}));
    }
    const precise=n=>n.toFixed(3).replace('.',',');
    function flat() {
      const manual=layout.scales?.flat;
      const clamp=(n,m,size)=>Math.max(m,Math.min(n,size-m));
      let cx=135,cy=103;
      if(manual){
        cx=clamp(cx,Math.min(210,g.flat[0]/manual/2+39),420);
        cy=clamp(cy,Math.min(148.5,g.flat[1]/manual/2+39),297);
      }
      const {scale,map,box:[l,t,r,b]}=projection(g.contour,cx,cy,214,104,true,manual);
      scales.flat=scale;
      title(cx,32,'DÉVELOPPÉ     /     '+ratioText(scale));
      doc.setLineWidth(.34);
      for(const poly of [g.contour,...g.holes])path(poly,map,true);
      const keep=[];
      // Même disposition des lignes de cote que sur la feuille de bureau.
      function measure(axis,a,z,level,side,value,notch=false){
        const point=(u,v)=>axis?[v,u]:[u,v];
        const line=level+side*(notch?7:17),size=notch?2.95:3.1;
        const center=(a+z)/2,s=fmt(value);
        doc.setLineWidth(.16).line(...point(a,line),...point(z,line));
        for(const [x,y] of [[a,z],[z,a]]){
          doc.line(...point(x,level+side*(notch?.6:10)),...point(x,line+side*(notch?1.3:2)));
          for(const k of [-1,1])doc.line(...point(x,line),...point(x+Math.sign(y-x)*(notch?1.3:2),line+k*(notch?.3:.45)));
        }
        doc.setFont('helvetica','normal').setFontSize(size*72/25.4);
        const half=doc.getTextWidth(s)/2,v=line+side*(notch?2.6:-2.3);
        if(axis)doc.text(s,v+size*.34,center+half,{angle:90});
        else doc.text(s,center-half,v+size*.34,{});
        if(notch){
          const lo=Math.min(a,z,center-half-1)-.6,hi=Math.max(a,z,center+half+1)+.6;
          const [low,high]=[line-side*.9,line+side*4.6].sort((a,b)=>a-b);
          keep.push([point(lo,low),point(hi,high)]);
        }
      }
      measure(0,l,r,b,1,g.flat[0]);measure(1,t,b,r,1,g.flat[1]);
      if(g.bounds)for(const sx of [-1,1])for(const sy of [-1,1]){
        const signs=[sx,sy],corner=signs.map((v,i)=>g.bounds[i][v===1?1:0]);
        const values=[0,1].map(axis=>setback(g.contour,corner,signs,axis));
        if(values.some((v,i)=>v<.01||v>g.flat[i]*.49))continue;
        const [x,y]=map(corner),[u,v]=map(corner.map((p,i)=>p-signs[i]*values[i]));
        measure(0,x,u,y,-sy,values[0],true);measure(1,y,v,x,sx,values[1],true);
      }
      const origin=map([d.sections?.[1]||0,d.sections?.[0]||0]);
      doc.setLineWidth(.42);
      for(const k of [0,1])for(const dir of [-1,1]){
        if(layout.sections2d?.[k?'y':'x']?.hidden)continue;
        const a=k?origin[0]:(dir<0?l:r)+dir*26,b0=k?(dir<0?t:b)+dir*26:origin[1];
        const point=(u,v)=>k?[a+v,b0+u]:[a+u,b0+v];
        doc.line(a,b0,...point(-dir*5,0)).line(a,b0,...point(0,6));
        for(const s of [-1,1])doc.line(a,b0,...point(.7*s,2.7));
        const [x,y]=point(0,9);lettering(x,297-y,k?'B':'A',4,8,'bold');
      }
      const lists=[[],[]];
      g.lines.forEach((line,i)=>{
        doc.setDrawColor(...(line.turn>0?blue:red)).setLineDashPattern(line.turn>0?[6,1,1,1]:[2,1],0).setLineWidth(.21);
        for(const [a,b] of spans(line))doc.line(...map(a),...map(b));
        const group=seq.get(i);
        let tag=i+1;
        if(group&&Math.abs(g.lines[group.start].at-g.lines[group.end].at)/scale<7*(group.end-group.start)){
          if(i!==Math.floor((group.start+group.end)/2))return;
          tag=(group.start+1)+'–'+(group.end+1);
        }
        const a=map(line.a),b=map(line.b),k=line.side>>1;
        lists[k].push({p:a[1-k]<b[1-k]?a:b,n:tag});
      });
      doc.setLineDashPattern([],0).setDrawColor(0).setLineWidth(.21);
      lists.forEach((list,k)=>{
        list.sort((a,b)=>a.p[k]-b.p[k]);
        const sep=Math.min(9,(k?136:224)/Math.max(1,list.length)),groups=[];
        list.forEach(({p},i)=>{
          groups.push([p[k]-i*sep,1]);
          while(groups.length>1&&groups.at(-2)[0]>groups.at(-1)[0]){
            const [a,n]=groups.pop(),[b,m]=groups.pop();
            groups.push([(a*n+b*m)/(n+m),n+m]);
          }
        });
        const places=groups.flatMap(([x,n])=>Array(n).fill(x));
        list.forEach(({p,n},i)=>{
          const u=places[i]+sep*i,q=k?[l-17,u]:[u,t-17];
          const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.max(.01,Math.hypot(dx,dy));
          const at=f=>[p[0]+dx*f,p[1]+dy*f];
          // Clip the leader against the actual protected rectangles.
          const gaps=[];
          for(const [lo,hi] of keep){
            let start=0,end=1;
            for(const axis of [0,1]){
              const delta=q[axis]-p[axis];
              if(Math.abs(delta)<1e-8){
                if(p[axis]<lo[axis]||p[axis]>hi[axis])end=-1;
              }else{
                const a=(lo[axis]-p[axis])/delta,b=(hi[axis]-p[axis])/delta;
                start=Math.max(start,Math.min(a,b));end=Math.min(end,Math.max(a,b));
              }
            }
            if(start<end)gaps.push([start,end]);
          }
          let from=0;
          for(const [start,end] of gaps.sort((a,b)=>a[0]-b[0])){
            if(start>from)doc.line(...at(from),...at(start));
            from=Math.max(end,from);
          }
          if(from<1)doc.line(...at(from),...q);
          for(const s of [-1,1])doc.line(...p,p[0]+(1.9*dx-s*.48*dy)/len,p[1]+(1.9*dy+s*.48*dx)/len);
          doc.setFillColor(255).circle(...q,Math.min(3.5,sep*.42),'FD');
          lettering(q[0],297-q[1],n,3.3,Math.min(6,sep*.67),'bold');
        });
      });
    }
    function section(poly,k) {
      const key=k?'y':'x',manual=layout.scales?.[key],width=d.base[k],rad=Math.PI/180;
      const before=d.edges[2*k],after=d.edges[2*k+1],base=before.length;
      const {outline,panels,ends}=root.BendGeo.sectionView(d,k);
      // Quand une découpe traverse le plan de section, intersecter les faces
      // triangulées comme sur PC, au lieu de rétablir un fond continu.
      function slice(at){
        const links=new Map(),chains=[];
        function node(x,y){
          const id=Math.round(x*1e5)+':'+Math.round(y*1e5);
          if(!links.has(id))links.set(id,{point:[x,y],edges:new Set()});
          return links.get(id);
        }
        const axis=1-k;
        for(const {xyz,indices} of root.BendGeo.mesh(d,1).meshes){
          for(let i=0;i<indices.length;i+=3){
            const hits=[];
            for(let j=0;j<3;j++){
              const a=3*indices[i+j],b=3*indices[i+(j+1)%3];
              const A=xyz[a+axis],B=xyz[b+axis];
              if((A>at)===(B>at))continue;
              const t=(at-A)/(B-A);
              hits.push(node(xyz[a+k]+t*(xyz[b+k]-xyz[a+k]),xyz[a+2]+t*(xyz[b+2]-xyz[a+2])));
            }
            const [a,b]=hits;
            if(a!==b){a.edges.add(b);b.edges.add(a)}
          }
        }
        for(const start of links.values()){
          if(start.used||!start.edges.size)continue;
          let prev=null,p=start;
          const ring=[];
          do{
            if(p.used||p.edges.size!==2)return [outline];
            p.used=true;
            const [a,b]=p.edges;
            ring.push(p.point);
            [prev,p]=[p,a===prev?b:a];
          }while(p!==start);
          // Retirer les sommets alignés, notamment les diagonales du fond.
          chains.push(ring.filter(([x,y],i)=>{
            const [u,v]=ring[(i+ring.length-1)%ring.length],[s,t]=ring[(i+1)%ring.length];
            return Math.abs((x-u)*(t-v)-(y-v)*(s-u))>1e-6*Math.hypot(s-u,t-v);
          }));
        }
        return chains.filter(r=>r.length>=3);
      }
      const at=Number(d.sections?.[k])||0;
      let contours=d.cuts?.length||at?slice(at):[outline];
      let cx=70+127*k,cy=81;
      doc.setTextColor(0).setDrawColor(0);
      const caption=k?'COUPE B-B':'COUPE A-A';
      if(!contours.length){
        lettering(cx,77,'Hors matière');title(cx,179,caption);scales[key]=1;breaks[key]=0;return;
      }
      const points=contours.flat(),xs=[...new Set(points.map(p=>p[0]))].sort((a,b)=>a-b);
      const zs=points.map(p=>p[1]),lo=xs[0],hi=xs.at(-1),min=Math.min(...zs),max=Math.max(...zs);
      const extent=hi-lo,height=max-min,fit=Math.max(extent/94,height/47);
      const full=[.2,.5,1,2,2.5,4,5,10,20,25,40,50,100].find(den=>den>=fit)||Math.ceil(fit);
      let gap=0,mid=0,scale=manual||full,levels=[];
      const choices=(manual?[manual]:[2,3,4,5]).filter(den=>den<full&&height<=47*den&&extent>94*den);
      function crossing(x){
        const levels=[];
        for(const ring of contours)ring.forEach(([u,v],i)=>{
          const [a,b]=ring[(i+1)%ring.length];
          if((u>x)===(a>x))return;
          levels.push(Math.abs(v-b)>1e-6?NaN:v);
        });
        return levels.sort((a,b)=>a-b);
      }
      const pairs=list=>list.slice(1).map((b,i)=>[list[i],b]);
      if(manual||full>2){
        // Premier choix PC : raccourcir seulement les deux peaux d'un
        // pan horizontal continu qui couvre au moins 40 % de la vue.
        for(const [a,b] of pairs(xs).sort(([a,b],[u,v])=>(v-u)-(b-a))){
          if(b-a<extent*.4)break;
          const z=crossing((a+b)/2);
          if(z.length!==2||!z.every(Number.isFinite))continue;
          const den=choices.find(s=>b-a-(extent-94*s)>=20*s);
          if(!den)continue;
          scale=den;mid=(a+b)/2;gap=extent-94*den;levels=z;break;
        }
      }
      if(!gap&&(manual||full>2)&&choices.length){
        // En présence d'un trou au milieu, réserver deux lèvres dans
        // l'épaisseur pleine puis éliminer uniquement la bande centrale.
        const outside=points.filter(p=>Math.abs(p[1])>d.t/2+1e-5).map(p=>p[0]);
        const l=Math.max(lo,...outside.filter(x=>x<0)),r=Math.min(hi,...outside.filter(x=>x>=0));
        const fullSpans=pairs([l,...xs.filter(x=>x>l&&x<r),r]).filter(([a,b])=>{
          const z=crossing((a+b)/2);
          return z.length===2&&Math.abs(z[0]+d.t/2)<1e-5&&Math.abs(z[1]-d.t/2)<1e-5;
        });
        for(const den of choices){
          const removed=extent-94*den,m=5*den,ideal=(l+r-removed)/2;
          let pos=Infinity;
          for(const [a,b] of fullSpans)for(const [u,v] of fullSpans){
            const start=Math.max(a,u-removed)+m,stop=Math.min(b,v-removed)-m;
            if(start>stop)continue;
            const x=Math.min(stop,Math.max(start,ideal));
            if(Math.abs(x-ideal)<Math.abs(pos-ideal))pos=x;
          }
          if(!Number.isFinite(pos))continue;
          const clip=(ring,bound,sign)=>{
            const out=[];
            ring.forEach(([x,y],i)=>{
              const [u,v]=ring[(i+1)%ring.length];
              if(sign*(x-bound)>=0)out.push([x,y]);
              if((x-bound)*(u-bound)<0)out.push([bound,y+(v-y)*(bound-x)/(u-x)]);
            });
            return out;
          };
          contours=contours.flatMap(ring=>[clip(ring,pos,-1),clip(ring,pos+removed,1)]).filter(r=>r.length>2);
          scale=den;mid=pos+removed/2;gap=removed;levels=[-d.t/2,d.t/2];break;
        }
      }
      if(manual){
        const mx=Math.min(210,(extent-gap)/scale/2+30),my=Math.min(148.5,height/scale/2+30);
        cx=Math.max(cx,mx);cy=Math.max(cy,my);
      }
      scales[key]=scale;breaks[key]=gap;
      const turns=[1,2,3].includes(layout.sections2d?.[key]?.turns)?layout.sections2d[key].turns:0;
      const titleY=turns||root.BendGeo.passGroups(g).length?Math.min(179,297-cy-((turns%2?extent-gap:height)/scale/2)-20):179;
      title(cx,titleY,caption+'     /     '+ratioText(scale));
      doc.pivot(cx,297-cy,turns);
      const project=([x,z])=>[cx+(x-(lo+hi)/2+(x>mid?-gap:gap)/2)/scale,cy+(z-(min+max)/2)/scale];
      const line=([x,y],[u,v])=>doc.line(x,297-y,u,297-v);
      function shape(ring){
        ring.forEach(([x,y],i)=>doc[i?'lineTo':'moveTo'](x,297-y));doc.close();
      }
      doc.setLineWidth(.26).setFillColor(102);
      for(const ring of contours){shape(ring.map(project));doc.fillStroke()}
      if(gap){
        const bx=project([mid,0])[0]-gap/(2*scale);
        const [b,t]=levels.map(z=>project([mid,z])[1]),m=(b+t)/2;
        doc.setFillColor(255);
        shape([[bx-3,b-.4],[bx+3,b-.4],[bx+3,t+.4],[bx-3,t+.4]]);
        doc.fill();
        doc.setLineWidth(.3);
        for(const x of [bx-3,bx+3]){
          const zig=[[x,b-3],[x,m-1.6],[x+1,m-.8],[x-1,m+.8],[x,m+1.6],[x,t+3]];
          for(const [a,b] of pairs(zig))line(a,b);
        }
      }
      // Croquage : une demi-inclinaison à chaque extrémité et un pas
      // angulaire constant. Le tableau conserve chaque cote et chaque angle.
      const grouped=new Set(),short=new Set(),groups=[],reach=new Map(),uWidths=[];
      for(const {start,end} of root.BendGeo.passGroups(g)){
        const {side,index:from,turn}=g.lines[end],to=g.lines[start].index;
        if((side>>1)!==k)continue;
        const wing=side%2,idx=i=>wing?base+1+i:base-1-i;
        const [p,q]=panels[wing][from].segment;
        const outer=g.radius+d.t+Math.hypot(q[0]-p[0],q[1]-p[1])/(2*Math.sin(Math.abs(turn)*rad));
        const sweep=Math.abs(turn)*2*(to-from);
        if(Math.abs(sweep-180)<1e-5){
          const a=panels[wing][from].bend[0],b=panels[wing][to].segment[0];
          if(Math.abs(a[0]-b[0])<.001)uWidths.push({x:a[0],low:Math.min(a[1],b[1]),high:Math.max(a[1],b[1]),dir:wing?1:-1});
        }
        const span=outer*Math.sin(Math.min(90,sweep)*rad);
        for(let i=from;i<=to;i++){
          grouped.add(idx(i));
          if(i<to)short.add(idx(i));
        }
        const previous=idx(from)- (wing?1:-1);
        if(!reach.has(previous))reach.set(previous,{});
        reach.get(previous)[previous===base&&!wing?'start':'end']=span;
        reach.set(idx(to),{...reach.get(idx(to)),start:span});
        groups.push(key.toUpperCase()+(wing?'+':'-')+' · '+(end-start+1)+' plis · '+fmt(sweep)+'° · Ø ext. '+fmt(2*outer)+' · Ø int. '+fmt(2*(outer-d.t)));
      }
      if(groups.length){
        doc.pivot(0,0,0);
        lettering(cx,297-titleY-6,groups.join('     '),2.85,105,'bold');
        doc.pivot(cx,297-cy,turns);
      }
      const [left,bottom]=project([lo,min]),[right]=project([hi,max]);
      const add=([x,y],[u,v],t=1)=>[x+t*u,y+t*v];
      const unit=angle=>[Math.cos(angle*rad),Math.sin(angle*rad)];
      doc.setLineWidth(.16);
      // Même prolongement à la tangente extérieure que dans la coupe de l'éditeur.
      const back=(side,i)=>(g.radius+d.t)*Math.tan(Math.min(90,Math.abs(d.edges[side][i]?.[1]||0))*rad/2);
      function arcDimension(segment,start,end){
        const [a,b]=segment,len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len<1e-8)return;
        const u=b.map((v,i)=>(v-a[i])/len);
        const p=project(add(a,u,-start)),q=project(add(b,u,end));
        let n=[-u[1],u[0]];
        if((p[0]-cx)*n[0]+(p[1]-cy)*n[1]<0)n=n.map(v=>-v);
        const dist=Math.max(8,...points.map(v=>{const [x,y]=project(v);return (x-p[0])*n[0]+(y-p[1])*n[1]+6}));
        for(const pt of [p,q])line(add(pt,n,1),add(pt,n,dist+1.5));
        const f=add(p,n,dist),h=add(q,n,dist);
        line(f,h);
        for(const [pt,s] of [[f,1],[h,-1]])for(const t of [-1,1])line(pt,add(add(pt,u,s*1.45),n,t*.34));
        let angle=Math.atan2(u[1],u[0])/rad;
        if(angle>90.01)angle-=180;
        if(angle< -90.01)angle+=180;
        const mid=add([(f[0]+h[0])/2,(f[1]+h[1])/2],n,2.4);
        const value=fmt(len+start+end);
        doc.setFont('helvetica','normal').setFontSize(3.1*72/25.4);
        const [x,y]=add(add(mid,unit(angle),-doc.getTextWidth(value)/2),unit(angle-90),3.1*.34);
        doc.text(value,x,297-y,{angle});
      }
      if(reach.has(base)){
        const r=reach.get(base);
        arcDimension([0,1].map(j=>panels[j][0]?.bend[0]||ends[j]),r.start??back(k*2,0),r.end??back(k*2+1,0));
      }
      for(const end of [0,1]){
        const sign=end?1:-1,wing=end?after:before;
        const side=k*2+end;
        let heading=0;
        wing.forEach(([length,turn],i)=>{
          const idx=end?base+1+i:base-1-i;
          heading+=turn;
          if(short.has(idx))return;
          if(reach.has(idx)){
            const r=reach.get(idx);
            arcDimension(panels[end][i].segment,r.start??back(side,i),r.end??back(side,i+1));
            if(grouped.has(idx)||Math.abs(Math.abs(turn)-90)<1e-5)return;
          }
          const [co,si]=unit(heading),u=[sign*co,si];
          const a=panels[end][i].dim[0],normal=[-sign*si,co];
          const corner=Math.abs(turn)>90?Math.sign(turn)*(g.radius+d.t/2):0;
          const origin=add(a,normal,corner),centerline=add(origin,u,length/2);
          if(centerline[0]<lo-d.t||centerline[0]>hi+d.t||centerline[1]<min-d.t||centerline[1]>max+d.t)return;
          const p=project(origin),q=add(p,u,length/scale);
          if(!reach.has(idx)){
          const outside=Math.abs(si)>.999999&&Math.abs(turn)===90;
          const lateral=groups.length&&outside?(p[0]<cx?-1:1):sign;
          const n=outside?[lateral,0]:normal.map(v=>-Math.sign(turn)*v);
          const dist=outside?lateral*((lateral>0?right:left)-p[0])+7:7.5;
          for(const pt of [p,q]){
            let start=.9;
            if(outside){
              const z=(pt[1]-project([0,0])[1])*scale;
              for(const v of points)if(Math.abs(v[1]-z)<d.t+.01)
                start=Math.max(start,lateral*(project(v)[0]-pt[0])+.9);
            }
            line(add(pt,n,start),add(pt,n,dist+1.5));
          }
          const f=add(p,n,dist),h=add(q,n,dist);
          line(f,h);
          for(const [pt,s] of [[f,1],[h,-1]])for(const t of [-1,1])line(pt,add(add(pt,u,s*1.45),n,t*.34));
          const labelAt=add(add(f,u,length/(2*scale)),n,2.35);
          let angle=Math.atan2(si,sign*co)/rad;
          if(angle>90.01)angle-=180;
          if(angle< -90.01)angle+=180;
          doc.setFont('helvetica','normal').setFontSize(3.1*72/25.4);
          const text=grouped.has(idx)?precise(length):fmt(length);
          const [x,y]=add(add(labelAt,unit(angle),-doc.getTextWidth(text)/2),unit(angle-90),3.1*.34);
          doc.text(text,x,297-y,{angle});
          }
          if(grouped.has(idx)||Math.abs(Math.abs(turn)-90)<1e-5)return;
          const r=corner?7:6;
          const center=corner?add(p,u,(g.radius+d.t-Math.abs(corner)*Math.tan(Math.abs(turn)*rad/2))/scale):p;
          const start=end?heading:180-heading,sweep=sign*Math.sign(turn)*(180-Math.abs(turn));
          const count=Math.ceil(Math.abs(sweep)/5);
          for(let j=0;j<=count;j++){
            const [X,Y]=add(center,unit(start+sweep*j/count),r);
            doc[j?'lineTo':'moveTo'](X,297-Y);
          }
          doc.stroke();
          const v=unit(start+sweep/2);
          let pos=add(center,v,r+3);
          if(Math.abs(turn)<90&&Math.abs(si)>.99)pos=add(pos,[-sign*2,-3*Math.sign(si)]);
          if(corner){
            pos=add(center,[-sign*18,si>0?5:-5]);
            const tip=add(center,v,r),elbow=add(tip,[-sign*6,0]);
            line(tip,elbow);line(elbow,add(pos,[sign*4,0]));
          }
          lettering(...pos,fmt(180-Math.abs(turn))+'°',3.1);
        });
      }
      // Faces parallèles du U, puis encombrement réel des retours inclus.
      if(uWidths.length===1&&!gap){
        const {x,low,high,dir}=uWidths[0],side=dir>0?right:left;
        function widthDim(a,b,at,outer){
          const y=project([x,a])[1],z=project([x,b])[1];
          if(b-a<.001)return;
          if(outer)for(const h of [a,b]){
            const start=project([h===min||h===max?points.find(p=>p[1]===h)[0]:x,h]);
            line(add(start,[dir,0],.6),[at+dir*1.3,start[1]]);
          }
          line([at,y],[at,z]);
          for(const [h,s] of [[y,1],[z,-1]])for(const t of [-1,1])
            line([at,h],[at+t*.4,h+s*1.6]);
          const text=fmt(b-a);
          doc.setFont('helvetica','normal').setFontSize(3.1*72/25.4);
          doc.text(text,at+dir*2.35+1.05,297-(y+z)/2+doc.getTextWidth(text)/2,{angle:90});
        }
        widthDim(low+d.t/2,high-d.t/2,project([x,0])[0],false);
        widthDim(low-d.t/2,high+d.t/2,side+dir*7,true);
        if(max-min>high-low+d.t+.01)widthDim(min,max,side+dir*15,true);
      }
      function horizontal(x,x2,y,value){
        line([x,y-8],[x2,y-8]);
        for(const [end,sign] of [[x,1],[x2,-1]]){
          line([end,y-1],[end,y-10]);
          for(const t of [-1,1])line([end,y-8],[end+sign*2,y-8+t*.45]);
        }
        lettering((x+x2)/2,y-5.7,groups.length?precise(value):fmt(value),3.1);
      }
      if(!reach.has(base))horizontal(project([-width/2,0])[0],project([width/2,0])[0],bottom-3,width);
      if(!reach.has(base)&&Math.abs(extent-width)>.01)horizontal(left,right,bottom-10,extent);
    }
    // Même repère en millimètres depuis le bas gauche que sheet_pdf.py.
    function lettering(x,y,value,size=3,width=100,font='normal',left=false){
      const s=String(value??'').replace(/[\r\n]+/g,' ');
      if(!s)return;
      doc.setFont('helvetica',font).setFontSize(72/25.4);
      const h=Math.min(size,width/Math.max(.01,doc.getTextWidth(s)));
      doc.setFontSize(h*72/25.4);
      doc.text(s,left?x:x-doc.getTextWidth(s)/2,297-y+h*.34,{align:'left',baseline:'alphabetic'});
    }
    const pageRows=17,pages=Math.max(1,Math.ceil(g.lines.length/pageRows));
    function table(page) {
      doc.setLineWidth(.18).setDrawColor(0).setTextColor(0);
      const row=(i,vals)=>{
        let x=seq.size?278.5:301.5,y=180-i*5;
        vals.forEach((v,j)=>{
          const w=[13,10,11,16,16,13,16,15][j];
          doc.setFillColor(232).rect(x,297-y-5,w,5,i?undefined:'FD');
          lettering(x+w/2,y+2.5,v,2.85,w-2,!j||!i?'bold':'normal');x+=w;
        });
      };
      row(0,['Repère','Côté','Sens','Angle int.','Cote ext.','Ri est.',...(seq.size?['Pas (mm)','Pliage']:[])]);
      g.lines.slice(page*pageRows,(page+1)*pageRows).forEach(({turn,side,length},i)=>{
        const id=page*pageRows+i,m=seq.get(id);
        const vals=['Pli '+(id+1),['X-','X+','Y-','Y+'][side],turn>0?'Haut':'Bas',
          (m?precise(m.angle):fmt(180-Math.abs(turn)))+'°',m?precise(length):fmt(length),fmt(g.radius)];
        if(seq.size)vals.push(m?.pitch?precise(m.pitch):'',m?precise(180-m.angle)+'°':'');
        row(i+1,vals);
      });
    }
    function tools(){
      const choice=root.BendPress?.toolChoice(d,g),punch=root.BendTools?.punches?.[choice?.ref];
      let name='À définir',die='V'+fmt(d.v);
      if(punch){
        const refs={30:{6:77,8:81,10:85,12:89,16:97,20:105,24:109,30:113,40:125,50:131},
          78:{6:79,8:83,10:87,12:91,16:99,20:107,24:111,30:117,40:129,50:135,60:140,80:148,100:155}};
        const ref=refs[choice.angle]?.[d.v];
        name=punch.name+' R'+punch.radius+' '+punch.angle+'° · '+choice.ref;
        die+=' · '+choice.angle+'°'+(ref?' · TP'+String(ref).padStart(5,'0'):'');
        for(const [cx,points,color] of [[78,punch.section,[245,184,92]],[93,root.BendPress.dieProfile(d.v,choice.angle*Math.PI/180),[79,194,163]]]){
          const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
          const w=Math.max(...xs)-x,h=Math.max(...ys)-y,k=Math.min(13/w,19/h);
          doc.setLineWidth(.2).setFillColor(...color);
          points.forEach(([a,b],i)=>doc[i?'lineTo':'moveTo'](cx+k*(a-x-w/2),20-k*(b-y-h/2)));
          doc.close();doc.fillStroke();
        }
      }
      for(const [y,key,value] of [[281,'Poinçon',name],[275,'Matrice',die]]){
        lettering(14,y,key,3,16,'bold',true);lettering(32,y,value,3,37,'normal',true);
      }
    }
    function footer(page){
      doc.setTextColor(0).setDrawColor(0).setLineWidth(.35);
      tools();
      doc.setLineWidth(.35).rect(342,253.5,70,9);
      lettering(344,39,'Plié par',3,16,'bold',true);
      lettering(14,29,'TRAITS DE PLIAGE',3.2,90,'bold',true);
      for(const [x,color,caption] of [[14,blue,'Haut'],[60,red,'Bas']]){
        doc.setDrawColor(...color).setLineDashPattern(x===14?[6,1,1,1]:[2,1],0).line(x,275,x+24,275);
        lettering(x+27,22,caption,3,18,'normal',true);
      }
      doc.setLineDashPattern([],0).setDrawColor(0).setLineWidth(.23).rect(167,262.5,245,26.5);
      for(const [x,low,high] of [[45,6.5,26.5],[70,6.5,21.5],[95,6.5,26.5],[130,6.5,11.5],[165,6.5,21.5],[210,0,21.5]])
        doc.line(167+x,289-low,167+x,289-high);
      for(const [y,start,end] of [[6.5,0,210],[11.5,0,45],[11.5,95,210],[16.5,0,210],[21.5,45,245]])
        doc.line(167+start,289-y,167+end,289-y);
      const project=d.project||{},rev=layout.revision||d.print_layout?.revision||'A';
      const field=(s,v)=>v?s+'    '+v:s;
      for(const [x,y,s,w] of [
        [1,21.5,field('Affaire',project.name),42],[1,14,field('N° affaire',project.number),42],
        [1,9,'Date    '+new Date().toLocaleDateString('fr-FR'),42],
        [46,24,'Débit',47],[96,24,'Désignation    '+(d.designation||'Tôle pliée'),145],
        [96,14,'Tôle    '+[...g.flat,d.t].map(fmt).join(' × ')+' mm',67],
        [96,9,'Matière  '+(d.material||''),33],[131,9,field('Finition',d.finish),32],
        [166,19,'Indice   '+rev+'     Feuille    '+(page+1)+'/'+pages,42],
        [166,14,field('Dessinateur',project.designer),42],[166,9,'Échelles indiquées   ·   A3',42]
      ])lettering(167+x,8+y,s,2.85,w,'italic',true);
      for(const [x,s] of [[57.5,'Repère'],[82.5,'Qté'],[130,field('Profil',d.profile)]])lettering(167+x,27,s,3,x===130?64:22,'italic');
      lettering(224.5,19.5,rep,5,23,'bolditalic');
      lettering(249.5,19.5,d.quantity,4,22,'italic');
      lettering(272,11.25,'P L A N   D E   P L I A G E     –     T Ô L E',4.6,205,'italic');
      if(g.approximateCuts)lettering(14,14,'Découpes approximatives · Vérifier sur ordinateur',3,140,'bold',true);
    }
    file.setProperties({title:'Plan de pliage - '+rep});
    const first=preview?Math.max(0,Math.min(pages-1,Math.trunc(index)||0)):0;
    for(let page=first;page<(preview?first+1:pages);page++){
      if(page>first)file.addPage('a3','landscape');
      doc.setLineWidth(.35).setDrawColor(0).rect(8,8,404,281);doc.setTextColor(...ink).setDrawColor(...ink);
      doc.group('flat',flat);
      g.sections.forEach((poly,i)=>doc.group(i?'y':'x',()=>section(poly,i)));
      doc.group('iso',()=>{
        title(341,16,'VUE 3D');
        iso(doc,d,layout,g);
      });
      doc.setDrawColor(...ink);
      doc.group('table',()=>table(page));
      footer(page);
    }
    if(preview)return {...doc.result(),scales,breaks,pages};
    return file.output('datauristring').split(',')[1];
  }
  const pdf=(d,g,layout)=>render(d,g,layout);
  const preview=(d,g,layout,page)=>render(d,g,layout,true,page);
  root.BendExports={pdf,dxf,preview,readLayout,saveLayout};
  if(typeof module!=='undefined')module.exports=root.BendExports;
})(globalThis);
