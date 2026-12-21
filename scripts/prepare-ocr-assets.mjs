import {mkdir,copyFile,readdir} from "node:fs/promises";
import path from "node:path";
const dest="public/ocr-engine";
await mkdir(dest+"/core",{recursive:true});await mkdir(dest+"/languages",{recursive:true});
await copyFile("node_modules/tesseract.js/dist/worker.min.js",dest+"/worker.min.js");
for(const f of await readdir("node_modules/tesseract.js-core"))if(/^tesseract-core.*\\.wasm(?:\\.js)?$/.test(f))await copyFile(path.join("node_modules/tesseract.js-core",f),dest+"/core/"+f);
for(const lang of ["eng","jpn"])await copyFile("node_modules/@tesseract.js-data/"+lang+"/4.0.0_best_int/"+lang+".traineddata.gz",dest+"/languages/"+lang+".traineddata.gz");
for(const pkg of ["tesseract.js","tesseract.js-core"]){
 const files=await readdir("node_modules/"+pkg);const license=files.find(f=>/^LICENSE/i.test(f));
 if(license)await copyFile("node_modules/"+pkg+"/"+license,dest+"/"+pkg+"-LICENSE");
}
console.log("Prepared pinned OCR worker, WASM and language assets. No runtime CDN.");
