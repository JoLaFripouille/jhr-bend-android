const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const asset='android/app/src/main/assets/jhr/engine.js';
const window={};
vm.runInNewContext(fs.readFileSync(asset,'utf8'),{window});
const context={console,setTimeout,clearTimeout,TextDecoder,TextEncoder,performance,atob,URL,WebAssembly,
    location:{href:'blob:null/test'},WorkerGlobalScope:function(){},importScripts(){throw Error('Accès externe inattendu.');}};
context.self=context;
let result;
context.postMessage=data=>{result=data;};
vm.runInNewContext(window.engineSource,context);
// Test local de la scène et des gestes, sans pilote graphique ni appareil.
const controls={},messages=[];
let scene,camera;
class MockRenderer {
  domElement={addEventListener:(key,handler)=>{controls[key]=handler;}};
  setPixelRatio(){}
  setSize(){}
  render(s,c){scene=s;camera=c;}
}
window.ReactNativeWebView={postMessage:s=>messages.push(JSON.parse(s))};
const view={window,THREE:{...require('three'),WebGLRenderer:MockRenderer},innerWidth:390,innerHeight:650,
  addEventListener(){},requestAnimationFrame:cb=>cb(),atob,setTimeout,clearTimeout,URL,Blob,
  document:{body:{appendChild(){}},addEventListener:(key,handler)=>{controls[key]=handler;}},
  Worker:class {
    postMessage(data){this.onmessage({data:result});}
    terminate(){}
  }
};
vm.runInNewContext(fs.readFileSync('viewer.js','utf8'),view);
const send=message=>controls.message({data:JSON.stringify(message)});
const touch=(name,pts)=>controls[name]({touches:pts.map(([clientX,clientY])=>({clientX,clientY})),preventDefault(){}});
assert.ok(messages[0].ready);
(async()=>{
  for(const name of process.argv.slice(2)){
    const bytes=Uint8Array.from(fs.readFileSync(name));
    await context.onmessage({data:{file:bytes.buffer,wasm:window.wasmBase64}});
    assert.ok(result?.triangles,result?.error);
    send({start:true,chunk:Buffer.from(bytes).toString('base64'),end:true});
    assert.equal(messages.at(-1).triangles,result.triangles);
    const group=scene.children[0], yaw=group.rotation.y, size=camera.right;
    touch('touchstart',[[30,10]]);
    touch('touchmove',[[80,30]]);
    assert.notEqual(group.rotation.y,yaw);
    touch('touchstart',[[10,10],[40,10]]);
    touch('touchmove',[[10,10],[90,10]]);
    assert.ok(camera.right<size);
    send({reset:true});
    assert.equal(group.rotation.y,yaw);
    assert.equal(camera.right,size);
    console.log('Worker WebAssembly',result.triangles,result.dims);
  }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
