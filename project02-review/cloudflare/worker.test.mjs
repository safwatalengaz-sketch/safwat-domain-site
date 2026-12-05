import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import worker from "./worker.mjs";
import manifest from "./assets-manifest.json" with {type:"json"};

const root=new URL("./.generated-assets/",import.meta.url);
const origin="https://safwat-project02-review.example.workers.dev";
const code="ab".repeat(32);
const post=(value=code,from=origin)=>new Request(origin+"/__staging/login",{method:"POST",headers:{origin:from,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code:value,next:"/works/"})});
const dispatch=(path,session=valid,options={})=>worker.fetch(new Request(origin+path,{...options,headers:{cookie:session,...options.headers}}),env);
let rateAllowed=true;
const env={
 REVIEW_ORIGIN:origin,STAGING_GATE_HASH:createHash("sha256").update(code).digest("hex"),STAGING_SESSION_KEY:"cd".repeat(32),STAGING_LOGIN_LIMIT:{async limit(){return {success:rateAllowed}}},STAGING_PUBLISHABLE:"test-only",
 ASSETS:{async fetch(request){
  const path=decodeURIComponent(new URL(request.url).pathname.slice(1));
  try{
   const b=await readFile(new URL(path,root));
   return new Response(request.method==="HEAD"?null:b,{headers:{"content-length":String(b.length)}});
  }catch{return new Response(null,{status:404});}
 }},
};
const loginResult=await worker.fetch(post(),env);
const valid=loginResult.headers.get("set-cookie").split(";")[0];
const original=globalThis.fetch;
globalThis.fetch=async target=>{
 const url=new URL(target);

 if(url.pathname.endsWith("safwat_v2_access_role"))return Response.json("VIEWER");
 if(url.pathname.endsWith("safwat_property_listings"))return Response.json([]);
 throw Error("Unexpected network request "+url.pathname);
};
test.after(()=>{globalThis.fetch=original});

test("staging session protects HTML, API and assets and rejects expired or tampered cookies",async ()=>{
 for(const path of ["/","/favicon.png","/__release.json","/cms01-feed.json","/ads-dashboard/properties/private-media"]){
  const denied=await dispatch(path,"");
  assert.equal(denied.status,403);
  assert.equal(denied.headers.get("x-safwat-release"),null);
  assert.equal(denied.headers.get("cache-control"),"private, no-store");
 }
 assert.equal((await dispatch("/",valid.replace(/=\d{10}/,"=1000000000"))).status,403);
 assert.equal((await dispatch("/",valid.replace(/.$/,valid.endsWith("0")?"1":"0"))).status,403);
 assert.equal((await worker.fetch(new Request("https://safwatalengaz.com/"),env)).status,421);
 assert.equal((await dispatch("/works/?ref=qa","",{headers:{"sec-fetch-mode":"navigate"}})).headers.get("location"),"/__staging/login?next=%2Fworks%2F%3Fref%3Dqa");
});
test("staging login enforces origin, rate limit and secure cookie settings",async ()=>{
 assert.equal((await worker.fetch(post(code,"https://other.example"),env)).status,403);
 assert.equal((await worker.fetch(post("ff".repeat(32)),env)).status,401);
 assert.equal(loginResult.status,303);
 assert.equal(loginResult.headers.get("location"),"/works/");
 assert.match(loginResult.headers.get("set-cookie"),/^__Host-safwat-stage=.*; Path=\/; Max-Age=28800; Secure; HttpOnly; SameSite=Lax$/);
 rateAllowed=false;
 try{assert.equal((await worker.fetch(post(),env)).status,429)}finally{rateAllowed=true}
});
test("standalone property management returns to the shared administration shell",async ()=>{
 const old=await dispatch("/ads-dashboard/properties/?edit=sample", "", {headers:{"sec-fetch-dest":"document"}});
 assert.equal(old.status,307);
 assert.equal(old.headers.get("location"),"/ads-dashboard/?tab=properties&edit=sample");
 const direct=await dispatch("/ads-dashboard/properties/?embed=1",valid,{headers:{"sec-fetch-dest":"document"}});
 assert.equal(direct.headers.get("location"),"/ads-dashboard/?tab=properties");
 const frame={headers:{"sec-fetch-dest":"iframe"}};
 const directIndex=await dispatch("/ads-dashboard/properties/index.html?embed=1&edit=sample",valid,frame);
 assert.equal(directIndex.status,307);
 assert.equal(directIndex.headers.get("location"),"/ads-dashboard/?tab=properties&edit=sample");
 assert.equal((await dispatch("/ads-dashboard/properties/?embed=1",valid,frame)).status,307);
 const template=await dispatch("/ads-dashboard/properties/editor-template",valid);
 assert.equal(template.status,200);
 assert.match(template.headers.get("content-type"),/^text\/plain/);
 assert.equal((await dispatch("/ads-dashboard/properties/editor-template","")).status,403);
});
test("legacy dashboard bookmarks keep reporting filters in the unified shell",async ()=>{
 const old=await dispatch("/ads-dashboard/?view=legacy&tab=snapchat", "");
 assert.equal(old.status,307);
 assert.equal(old.headers.get("location"),"/ads-dashboard/?tab=snapchat");
 const direct=await dispatch("/ads-dashboard/index.html?tab=tiktok",valid);
 assert.equal(direct.headers.get("location"),"/ads-dashboard/?tab=tiktok");
 const dashboard=await dispatch("/ads-dashboard/?tab=snapchat",valid);
 assert.equal(dashboard.status,200);
 assert.match(await dashboard.text(),/data-tab="snapchat"/);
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

test("staging callback establishes the cookie without redirecting the browser fragment",async ()=>{
  const request = post();
  request.headers.set("X-Staging-Callback","1");
  const result = await worker.fetch(request,env);
  assert.equal(result.status,204);
  assert.equal(result.headers.get("location"),null);
  assert.match(result.headers.get("set-cookie"), /; Secure; HttpOnly; SameSite=Lax$/);
  const loginPage = await worker.fetch(new Request(origin+"/__staging/login"),env);
  const policy = loginPage.headers.get("content-security-policy");
  const nonce = policy.match(/script-src 'nonce-([a-f0-9]+)'/)[1];
  assert.ok((await loginPage.text()).includes('<script nonce="'+nonce+'">'));
});
