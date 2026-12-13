const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = require('./model');
(async()=>{
  const occt=await require('occt-import-js')();
  assert.throws(()=>read(occt,Buffer.from('pas un STEP')), /STEP texte/);
  assert.throws(()=>read(occt,new Uint8Array(0)),/vide/);
  for(const name of process.argv.slice(2)){
    const scene=read(occt,fs.readFileSync(name));
    console.log(require('node:path').basename(name), scene.meshes.length, scene.triangles, scene.dims);
    assert.ok(scene.triangles>0);
    if(/[/\\]M01\.step$/i.test(name)){
      const sorted=scene.dims.slice().sort((a,b)=>a-b);
      [89.5,161.6,2602].forEach((n,i)=>assert.ok(Math.abs(n-sorted[i])<0.2));
    }
  }
})().catch(err=>{console.error(err.message); process.exitCode=1;});
