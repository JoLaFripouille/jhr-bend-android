/* Pan and pinch in SVG coordinates, independent of the drawing scale. */
(() => {
  'use strict';
  const views=new Map();
  function bind(svg,key,canPan=()=>true){
    const previous=views.get(key);
    if(previous?.svg===svg)return;
    const {x,y,width,height}=svg.viewBox.baseVal;
    if(!(width>0&&height>0))throw Error('La vue 2D doit avoir une viewBox valide.');
    const home=svg.getAttribute('viewBox');
    const view={svg,offset:previous?.offset,reset};
    views.set(key,view);
    const fingers=new Map();
    let drag=null,pinching=false,anchor=null,blockClick=false;

    function reset(){
      drag=anchor=null;
      view.offset=null;
      svg.setAttribute('viewBox',home);
    }
    function apply([dx,dy,ratio]){
      view.offset=[dx,dy,ratio];
      svg.setAttribute('viewBox',[x+dx*width,y+dy*height,width*ratio,height*ratio].join(' '));
    }
    if(view.offset)apply(view.offset);
    function stop(e){
      if(e.cancelable)e.preventDefault();
      e.stopImmediatePropagation();
    }
    function handle(e,points,changed){
      if(points.length>=2&&!pinching){
        pinching=blockClick=true;
        svg.dispatchEvent(new CustomEvent('canceltrace'));
      }
      if(!pinching)return;
      stop(e);
      if(!points.length)pinching=false;
      if(points.length!==2||changed)anchor=null;
      if(points.length!==2)return;
      const [a,b]=points;
      const cx=(a.clientX+b.clientX)/2,cy=(a.clientY+b.clientY)/2;
      const span=Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY));
      if(!anchor){
        const matrix=svg.getScreenCTM();
        if(!matrix)return;
        // Freeze the transform so movement remains stable after every viewBox change.
        const inv=matrix.inverse(),point=new DOMPoint(cx,cy).matrixTransform(inv);
        const box=svg.viewBox.baseVal;
        anchor={inv,point,span,x:box.x,y:box.y,scale:box.width/width};
        return;
      }
      const at=new DOMPoint(cx,cy).matrixTransform(anchor.inv);
      const ratio=Math.max(1/80,Math.min(4,anchor.scale*anchor.span/span));
      const factor=ratio/anchor.scale;
      apply([(anchor.point.x-(at.x-anchor.x)*factor-x)/width,
             (anchor.point.y-(at.y-anchor.y)*factor-y)/height,ratio]);
    }

    svg.style.touchAction='none';
    const opts={capture:true,passive:false};
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel']){
      svg.addEventListener(type,e=>{
        if(e.pointerType!=='touch'){
          if(type==='pointerdown')blockClick=false;
          return;
        }
        if(type==='pointerdown'){
          if(!fingers.size)blockClick=false;
          fingers.set(e.pointerId,e);
          if(fingers.size>=2&&svg.setPointerCapture){
            for(const id of fingers.keys()){
              try{svg.setPointerCapture(id);}catch{} // synthetic event or cancelled pointer
            }
          }
        }else if(!fingers.has(e.pointerId))return;
        else if(type==='pointermove')fingers.set(e.pointerId,e);
        else fingers.delete(e.pointerId);
        if(type==='pointerdown'){
          drag=null;
          if(fingers.size===1&&!pinching&&canPan(e)){
            const inv=svg.getScreenCTM().inverse();
            const origin=new DOMPoint(e.clientX,e.clientY).matrixTransform(inv);
            const [dx,dy,ratio]=view.offset||[0,0,1];
            drag={inv,origin,dx,dy,ratio,x:e.clientX,y:e.clientY};
          }
        }else if(drag){
          if(type==='pointermove'){
            if(!blockClick&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<9)return;
            if(!blockClick){
              blockClick=true;
              svg.dispatchEvent(new CustomEvent('canceltrace'));
              try{svg.setPointerCapture(e.pointerId);}catch{}
            }
            const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(drag.inv);
            apply([drag.dx+(drag.origin.x-point.x)/width,drag.dy+(drag.origin.y-point.y)/height,drag.ratio]);
          }else drag=null;
          if(blockClick){stop(e);return;}
        }
        handle(e,Array.from(fingers.values()),type!=='pointermove');
      },opts);
    }
    // Touch events follow pointer events in WebView. Consume both event streams
    // during the pinch, including the last finger after its partner has lifted.
    for(const type of ['touchstart','touchmove','touchend','touchcancel']){
      svg.addEventListener(type,e=>{
        if(window.PointerEvent){
          if(pinching||blockClick)stop(e);
          return;
        }
        const points=Array.from(e.touches);
        if(type==='touchstart'&&points.length===1)blockClick=false;
        handle(e,points,type!=='touchmove');
      },opts);
    }
    svg.addEventListener('click',e=>{if(blockClick)stop(e);},true);
  }
  function reset(key){
    if(key===undefined){for(const view of views.values())view.reset();}
    else views.get(key)?.reset();
  }
  window.Touch2D={bind,reset};
})();
