self.onmessage=async({data})=>{
  try {
    const raw = atob(data.wasm);
    const wasmBinary = new Uint8Array(raw.length);
    for (let i=0;i<raw.length;i++) wasmBinary[i]=raw.charCodeAt(i);
    const occt = await occtimportjs({wasmBinary});
    const result = readStep(occt, new Uint8Array(data.file));
    self.postMessage(result,result.meshes.flatMap(m=>[m.xyz.buffer,m.indices.buffer]));
  } catch(e) { self.postMessage({error:e.message || 'Impossible de lire ce STEP.'}); }
};
