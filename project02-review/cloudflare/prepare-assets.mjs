import {createHash} from "node:crypto";
import {mkdir,readFile,writeFile,copyFile} from "node:fs/promises";
import {dirname,resolve,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,"..");
const production=process.argv[2]==="--production";
if(process.argv.length>(production?3:2))throw Error("Use --production or omit arguments");
const output=resolve(here,production?".production-assets":".generated-assets");
const manifest=JSON.parse(await readFile(resolve(root,"RELEASE_MANIFEST.json"),"utf8"));
const sha=body=>createHash("sha256").update(body).digest("hex");
if(sha(JSON.stringify(manifest.files))!==manifest.release)throw Error("Release fingerprint mismatch");
// Retain the deployed first-party collector and advertising integrations byte-for-byte.
const productionBaseline="d1b1343d9c34987d28fd5c90d1db06822cf9f6e2";
const productionFiles=new Map(production?["marketing.js","marketing-config.js","robots.txt","sitemap.xml"].map(name=>[
 "origin/"+name,execFileSync("git",["-C",root,"show",productionBaseline+":"+name]),
]):[]);
await mkdir(output);
const large={};
const effectiveFiles=[];
const max=25*1024*1024, chunkSize=8*1024*1024;
for(const item of manifest.files){
 const path=resolve(root,item.file);
 if(relative(root,path).startsWith(".."))throw Error("Invalid manifest path");
 const source=await readFile(path);
 if(source.length!==item.bytes||sha(source)!==item.sha256)throw Error("Manifest mismatch: "+item.file);
 const content=productionFiles.get(item.file)??source;
 const effective={...item,bytes:content.length,sha256:sha(content)};
 effectiveFiles.push(effective);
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
  large["/"+asset]={length:content.length,sha256:effective.sha256,type:asset.endsWith(".webm")?"video/webm":"video/mp4",chunks};
 }else{
  if(content.length>max)throw Error("Oversized non-video asset: "+asset);
  await mkdir(dirname(resolve(output,asset)),{recursive:true});
  if(content===source)await copyFile(path,resolve(output,asset));
  else await writeFile(resolve(output,asset),content);
 }
}
for(const [file,content] of productionFiles){
 if(effectiveFiles.some(item=>item.file===file))continue;
 await writeFile(resolve(output,file.slice("origin/".length)),content);
 effectiveFiles.push({file,bytes:content.length,sha256:sha(content)});
}
const adapterFiles=production
 ?["router.mjs","video.mjs","worker.production.mjs","wrangler.production.json","prepare-assets.mjs"]
 :["router.mjs","session.mjs","video.mjs","worker.mjs","wrangler.json","prepare-assets.mjs"];
const adapterHashes=await Promise.all(adapterFiles.map(async file=>[file,sha(await readFile(resolve(here,file)))]));
const adapter=sha(JSON.stringify(adapterHashes));
const environment=production?"production":manifest.environment;
const release=production?sha(JSON.stringify({environment,files:effectiveFiles})):manifest.release;
await writeFile(resolve(here,production?"assets-manifest.production.json":"assets-manifest.json"),JSON.stringify({release,environment,adapter,adapterHashes,large,...(production&&{productionBaseline,files:effectiveFiles})},null,2)+"\n");
console.log(JSON.stringify({release,environment,assetDirectory:output,largeAssets:Object.keys(large).length}));
