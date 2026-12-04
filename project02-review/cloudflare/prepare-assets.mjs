import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile,copyFile} from "node:fs/promises";
import {dirname,resolve,relative} from "node:path";
import {fileURLToPath} from "node:url";

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,"..");
const output=resolve(here,".generated-assets");
await mkdir(output);
const manifest=JSON.parse(await readFile(resolve(root,"RELEASE_MANIFEST.json"),"utf8"));
const sha=body=>createHash("sha256").update(body).digest("hex");
if(sha(JSON.stringify(manifest.files))!==manifest.release)throw Error("Release fingerprint mismatch");
const large={};
const max=25*1024*1024, chunkSize=8*1024*1024;
for(const item of manifest.files){
 const path=resolve(root,item.file);
 if(relative(root,path).startsWith(".."))throw Error("Invalid manifest path");
 const content=await readFile(path);
 if(content.length!==item.bytes||sha(content)!==item.sha256)throw Error("Manifest mismatch: "+item.file);
 let asset;
 if(item.file.startsWith("origin/"))asset=item.file.slice(7);
 if(item.file.startsWith("dashboard/"))asset="_safwat/dashboard/"+item.file.slice(10);
 if(!asset)continue;
 if(/\.(mp4|webm)$/i.test(asset)){

  const chunks=[];
  for(let offset=0;offset<content.length;offset+=chunkSize){
   const bytes=content.subarray(offset,offset+chunkSize);
   const name="_safwat/chunks/"+sha(asset)+"/"+chunks.length+".bin";
   await mkdir(dirname(resolve(output,name)),{recursive:true});
   await writeFile(resolve(output,name),bytes);
   chunks.push({name,start:offset,length:bytes.length});
  }
  large["/"+asset]={length:content.length,sha256:item.sha256,type:asset.endsWith(".webm")?"video/webm":"video/mp4",chunks};
 }else{
  if(content.length>max)throw Error("Oversized non-video asset: "+asset);
  await mkdir(dirname(resolve(output,asset)),{recursive:true});
  await copyFile(path,resolve(output,asset));
 }
}
const adapterFiles=["access.mjs","video.mjs","worker.mjs","wrangler.json","prepare-assets.mjs"];
const adapterHashes=await Promise.all(adapterFiles.map(async file=>[file,sha(await readFile(resolve(here,file)))]));
const adapter=sha(JSON.stringify(adapterHashes));
await writeFile(resolve(here,"assets-manifest.json"),JSON.stringify({release:manifest.release,environment:manifest.environment,adapter,adapterHashes,large},null,2)+"\n");
console.log(JSON.stringify({release:manifest.release,assetDirectory:output,largeAssets:Object.keys(large).length}));

