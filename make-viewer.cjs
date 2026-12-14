const fs=require('node:fs');
const path=require('node:path');
const out=path.join(__dirname,'android','app','src','main','assets','jhr');
fs.mkdirSync(out,{recursive:true});
const occt='node_modules/occt-import-js/dist/';
for(const file of ['license.occt-import-js.txt','license.occt.txt']) fs.copyFileSync(occt+file,path.join(out,file));
fs.copyFileSync('node_modules/three/LICENSE',path.join(out,'license.three.txt'));
fs.copyFileSync('node_modules/three/build/three.min.js',path.join(out,'three.min.js'));
fs.copyFileSync('viewer.js',path.join(out,'viewer.js'));
fs.copyFileSync('viewer.html',path.join(out,'index.html'));
// Police de plan facultative, fournie uniquement pour la compilation locale.
const font=process.env.JHR_PLAN_FONT;
const face=font?fs.readFileSync(font).toString('base64'):'';
fs.writeFileSync(path.join(out,'plan-font.js'),face?`
window.planFont='${face}';
const planFace=new FontFace('JHRPlan',Uint8Array.from(atob(window.planFont),c=>c.charCodeAt(0)),{style:'italic'});
document.fonts.add(planFace);
planFace.load();`:'');
const src=fs.readFileSync(occt+'occt-import-js.js','utf8')+'\n'+fs.readFileSync('model.js','utf8')+'\n'+fs.readFileSync('worker.js','utf8');
const wasm=fs.readFileSync(occt+'occt-import-js.wasm').toString('base64');
fs.writeFileSync(path.join(out,'engine.js'),'window.engineSource='+JSON.stringify(src)+';\nwindow.wasmBase64="'+wasm+'";\n');
for(const file of ['geometry.js','exports.js','editor.js','editor.css','touch2d.js','tools.js','press.js','press-cut.js','studio.js','plan.js','plan.css','projet.js','projet.css'])fs.copyFileSync(file,path.join(out,file));
for(const [file,target] of [['jspdf/dist/jspdf.umd.min.js','pdf.js'],['jspdf/LICENSE','license.jspdf.txt'],['polygon-clipping/dist/polygon-clipping.umd.min.js','polygon.js'],['polygon-clipping/LICENSE.md','license.polygon.txt']])fs.copyFileSync('node_modules/'+file,path.join(out,target));

const scan=['three.min.js','polygon.js','tools.js','geometry.js','press.js'].map(file=>fs.readFileSync(path.join(out,file),'utf8')).join('\n;\n')+
  '\n;self.bendProgress=progress=>self.postMessage({progress});self.onmessage=({data})=>{try{self.postMessage(data.order?BendPress.reviewSequence(data.d,data.order):BendPress.review(data.d))}catch(e){self.postMessage({error:e.message})}};';
fs.appendFileSync(path.join(out,'engine.js'),'\nwindow.scanSource='+JSON.stringify(scan)+';\n');
