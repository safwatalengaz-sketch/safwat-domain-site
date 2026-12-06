import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";
import worker from "./worker.production.mjs";

const origin = "https://safwatalengaz.com";
const directory = new URL("./.production-assets",import.meta.url);
const env = {
 PRODUCTION_PUBLISHABLE:"sb_publishable_fixture",
 ASSETS:{async fetch(request){
  const path = new URL(request.url).pathname;
  try{
   const file = await readFile(new URL("." + path, directory.href + "/"));
   return new Response(file,{headers:{"content-type":path.endsWith(".png")?"image/png":"text/html"}});
  }catch{return new Response(null,{status:404});}
 }},
};
const get = path => worker.fetch(new Request(origin+path),env);
test("public HTML exposes branded metadata without JavaScript and canonicalizes tracked links",async()=>{
 const home = await (await get("/?utm_source=test")).text();
 const contact = await (await get("/contact/?utm_source=test")).text();
 for(const [html,path] of [[home,"/"],[contact,"/contact"]]){
  assert.ok(html.includes('rel="canonical" href="'+origin+path+'"'));
  assert.ok(html.includes('property="og:url" content="'+origin+path+'"'));
  for(const key of ["og:site_name","og:title","og:description","og:image","twitter:card","twitter:image","apple-touch-icon"]) assert.ok(html.includes(key),key);
  assert.ok(html.includes(origin+"/brand/pwa-61/share.png"));
 }
 const manifest = await get("/manifest.json");
 assert.match(manifest.headers.get("content-type"),/^application\/manifest\+json/);
 const data = await manifest.json();
 assert.equal(data.display,"standalone");
 assert.equal(data.name,"صفوة الإنجاز");
 assert.equal(data.id,"/");
 assert.equal(data.scope,"/");
 assert.equal(data.start_url,"/");
 assert.ok(data.icons.some(icon=>icon.purpose==="maskable"));
 for(const icon of data.icons){
  const response = await get(icon.src);
  const bytes = Buffer.from(await response.arrayBuffer());
  const [width,height] = icon.sizes.split("x").map(Number);
  assert.equal(bytes.readUInt32BE(16),width);
  assert.equal(bytes.readUInt32BE(20),height);
  assert.match(response.headers.get("cache-control"),/immutable/);
 }
 assert.match((await get("/pwa-worker.js")).headers.get("cache-control"),/no-store/);
 assert.match((await get("/brand/pwa-61/favicon.png?x=1")).headers.get("cache-control"),/no-store/);
 assert.match((await get("/ads-dashboard/")).headers.get("cache-control"),/no-store/);
});

test("service worker intercepts only credential-free branding and retires only its obsolete caches",async()=>{
 const callbacks = {};
 const deleted = [];
 const network = [];
 const stored = [];
 let asset;
 const context = {
  URL,Request,
  fetch:async request=>{
   network.push(request);
   return new Response("fixture",{headers:{"content-type":"image/png","cache-control":"public, immutable"}});
  },
  caches:{
   keys:async()=>["safwat-public-brand-60","safwat-public-brand-61","other-cache"],
   delete:async key=>deleted.push(key),
   open:async()=>({match:async()=>asset,put:async (request,response)=>{stored.push(request.url);asset=response;}}),
  },
  self:{location:{origin},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(event,callback)=>callbacks[event]=callback},
 };
 vm.runInNewContext(await readFile(new URL("../origin/pwa-worker.js",import.meta.url),"utf8"),context);
 let activate;
 callbacks.activate({waitUntil:value=>{activate=value;}});
 await activate;
 assert.deepEqual(deleted,["safwat-public-brand-60"]);
 function trigger(path,{method="GET",destination="image",headers={}}={}){
  let result;
  callbacks.fetch({request:{url:new URL(path,origin).href,method,destination,headers:new Headers(headers)},respondWith:value=>{result=value;}});
  return result;
 }
 for(const path of ["/","/account/","/ads-dashboard/","/company-settings.json","/ads-dashboard/properties/private-media","/properties/sample/cover.jpg","https://example.com/brand/pwa-61/icon-192.png","/brand/pwa-61/icon-192.png?test=1"]) assert.equal(trigger(path),undefined,path);
 assert.equal(trigger("/brand/pwa-61/icon-192.png",{headers:{Authorization:"Bearer fixture"}}),undefined);
 assert.equal(trigger("/brand/pwa-61/icon-192.png",{headers:{Range:"bytes=0-128"}}),undefined);
 assert.equal(trigger("/brand/pwa-61/icon-192.png",{destination:"document"}),undefined);
 assert.equal((await trigger("/brand/pwa-61/icon-192.png")).status,200);
 assert.equal(network[0].credentials,"omit");
 assert.deepEqual(stored,[origin+"/brand/pwa-61/icon-192.png"]);
 await trigger("/brand/pwa-61/icon-192.png");
 assert.equal(network.length,1);
});
