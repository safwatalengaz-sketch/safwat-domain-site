import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import worker from "./worker.mjs";
import manifest from "./assets-manifest.json" with {type:"json"};

const root=new URL("./.generated-assets/",import.meta.url);
const origin="https://safwat-project02-review.example.workers.dev";
const issuer="https://safwat-local-test.cloudflareaccess.com";
const audience="ab".repeat(32);
const keys=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",hash:"SHA-256",modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",keys.publicKey),kid:"qa"};
const tokenPart=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
async function token(extra={}){
 const head=tokenPart({alg:"RS256",kid:"qa"});
 const claims=tokenPart({iss:issuer,aud:[audience],exp:Date.now()/1000|0,sub:"test-only",...extra});
 const bytes=new TextEncoder().encode(head+"."+claims);
 return head+"."+claims+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",keys.privateKey,bytes)).toString("base64url");
}
const valid=await token({exp:Math.floor(Date.now()/1000)+300});
const dispatch=(path,assertion=valid,options={})=>worker.fetch(new Request(origin+path,{...options,headers:{"cf-access-jwt-assertion":assertion,...options.headers}}),env);
const env={
 REVIEW_ORIGIN:origin,ACCESS_ISSUER:issuer,ACCESS_AUDIENCE:audience,STAGING_PUBLISHABLE:"test-only",
 ASSETS:{async fetch(request){
  const path=decodeURIComponent(new URL(request.url).pathname.slice(1));
  try{
   const b=await readFile(new URL(path,root));
   return new Response(request.method==="HEAD"?null:b,{headers:{"content-length":String(b.length)}});
  }catch{return new Response(null,{status:404});}
 }},
};
const original=globalThis.fetch;
globalThis.fetch=async target=>{
 const url=new URL(target);
 if(url.origin===issuer)return Response.json({keys:[jwk]});
 if(url.pathname.endsWith("safwat_v2_access_role"))return Response.json("VIEWER");
 if(url.pathname.endsWith("safwat_property_listings"))return Response.json([]);
 throw Error("Unexpected network request "+url.pathname);
};
test.after(()=>{globalThis.fetch=original});

test("stops unauthenticated, expired and wrong audience before assets",async ()=>{
 const denied=await dispatch("/__release.json","");
 assert.equal(denied.status,403);
 assert.equal(denied.headers.get("x-safwat-release"),null);
 assert.equal(denied.headers.get("x-safwat-worker-adapter"),null);
 assert.equal((await dispatch("/",await token({exp:1}))).status,403);
 assert.equal((await dispatch("/",await token({exp:Math.floor(Date.now()/1000)+30,aud:["other"]}))).status,403);
 assert.equal((await dispatch("/",valid.slice(0,valid.lastIndexOf(".")+1)+"AAAA")).status,403);
 assert.equal((await worker.fetch(new Request("https://safwatalengaz.com/"),env)).status,421);
});
test("renders exact assets and controlled dashboard with immutable release identifier",async ()=>{
 const site=await dispatch("/works/");
 assert.equal(site.status,200);
 assert.equal(site.headers.get("cache-control"),"private, no-store");
 assert.equal(site.headers.get("x-safwat-release"),manifest.release);
 const dash=await dispatch("/ads-dashboard/");
 const expected=await readFile(new URL("_safwat/dashboard/index.html",root),"utf8");
 assert.equal(await dash.text(),expected);
 const route=await dispatch("/properties/mb-254?utm_source=snapchat");
 assert.equal(route.status,308);
 assert.equal(route.headers.get("location"),"/properties/mb-254/?utm_source=snapchat");
 assert.equal((await dispatch("/properties/private-fixture/")).status,404);
 assert.equal((await dispatch("/cms01-feed.json")).status,200);
});
test("private media separately requires existing owner authorization",async ()=>{
 const path="/ads-dashboard/properties/private-media?path=sample%2Fcover.jpg";
 assert.equal((await dispatch(path)).status,401);
 assert.equal((await dispatch(path,valid,{headers:{authorization:"Bearer test-viewer"}})).status,403);
});
test("reassembles original Ranouna video, supports crossing chunk boundary and rejects internal chunk URL",async ()=>{
 const [url,asset]=Object.entries(manifest.large).find(([url])=>url.includes("ranouna-villa-web"));
 const full=await dispatch(url);
 assert.equal(full.status,200);
 const actual=Buffer.from(await full.arrayBuffer());
 assert.equal(actual.length,asset.length);
 assert.equal(createHash("sha256").update(actual).digest("hex"),asset.sha256);
 const boundary=asset.chunks[1].start;
 const sample=await dispatch(url,valid,{headers:{range:"bytes="+(boundary-8)+"-"+(boundary+16)}});
 assert.equal(sample.status,206);
 assert.deepEqual(Buffer.from(await sample.arrayBuffer()),actual.subarray(boundary-8,boundary+17));
 const head=await dispatch(url,valid,{method:"HEAD",headers:{range:"bytes=-16"}});
 assert.equal(head.status,206);
 assert.equal(head.headers.get("content-length"),"16");
 assert.equal(await head.text(),"");
 assert.equal((await dispatch(url,valid,{headers:{range:"bytes="+asset.length+"-"}})).status,416);
 assert.equal((await dispatch("/"+asset.chunks[0].name)).status,404);
});



test("smaller video also supports a byte-range response",async ()=>{
 const [url,asset]=Object.entries(manifest.large).find(([,item])=>item.chunks.length===1);
 const response=await dispatch(url,valid,{headers:{range:"bytes=10-19"}});
 const original=await readFile(new URL(asset.chunks[0].name,root));
 assert.equal(response.status,206);
 assert.equal(response.headers.get("content-type"),asset.type);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),original.subarray(10,20));
});
