// Ce module tourne dans le worker de la vue 3D et dans les tests Node.
function readStep(occt, bytes) {
  if (!bytes.length || bytes.length > 12*1024*1024) throw Error("Fichier vide ou supérieur à 12 Mo.");
  const marker = String.fromCharCode(...bytes.subarray(0, 2048));
  if (!marker.toUpperCase().includes("ISO-10303-21;")) throw Error("Le contenu ne correspond pas à un STEP texte.");
  const result = occt.ReadStepFile(bytes, {
    linearUnit: "millimeter", linearDeflectionType: "absolute_value",
    linearDeflection: 0.08, angularDeflection: 0.26,
  });
  if (!result.success || !result.meshes?.length) throw Error("Aucune surface triangulable dans ce STEP.");
  let triangles = 0;
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  const meshes = result.meshes.map(m => {
    const xyz = new Float32Array(m.attributes.position.array);
    const indices = new Uint32Array(m.index.array);
    if (!xyz.length || xyz.length % 3 || indices.length % 3) throw Error("Maillage incomplet.");
    for (let i=0; i<xyz.length; i++) {
      if (!Number.isFinite(xyz[i])) throw Error("Coordonnées invalides.");
      min[i%3] = Math.min(min[i%3],xyz[i]); max[i%3] = Math.max(max[i%3],xyz[i]);
    }
    for (const id of indices) if (id >= xyz.length / 3) throw Error("Indice de maillage invalide.");
    triangles += indices.length / 3;
    if (triangles>600000) throw Error("Pièce trop détaillée pour cette version mobile.");
    return {xyz,indices};
  });
  const dims = max.map((v,i)=>v-min[i]);
  if (!triangles || Math.max(...dims)<1e-6) throw Error("Géométrie vide.");
  return {meshes, triangles, dims, center:max.map((v,i)=>(min[i]+v)/2)};
}
if (typeof module !== 'undefined') module.exports = readStep;
