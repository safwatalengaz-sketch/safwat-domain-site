import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import worker from "./worker.production.mjs";
import manifest from "./assets-manifest.production.json" with {type:"json"};

const origin="https://safwatalengaz.com";
const browserKey="sb_publishable_fixture";
const env={
 PRODUCTION_PUBLISHABLE:browserKey,
 ASSETS:{async fetch(request){
  try{
   const file=new URL("./.production-assets"+new URL(request.url).pathname,import.meta.url);
   return new Response(await readFile(file));
  }catch{return new Response(null,{status:404});}
 }},
};
const dispatch=(path,settings=env)=>worker.fetch(new Request(origin+path),settings);

test("production serves the candidate publicly without a staging session",async()=>{
 const homepage=await dispatch("/");
 const dashboard=await dispatch("/ads-dashboard/");
 assert.equal(homepage.status,200);
 assert.equal(homepage.headers.get("x-robots-tag"),null);
 assert.equal(dashboard.status,200);
 assert.equal(dashboard.headers.get("x-robots-tag"),"noindex, nofollow");
 assert.match(await dashboard.text(),/id="sign-in"/);
 assert.equal((await dispatch("/ads-dashboard/properties/?edit=sample")).headers.get("location"),"/ads-dashboard/?tab=properties&edit=sample");
 const version=await (await dispatch("/__release.json")).json();
 assert.equal(version.environment,"production");
 assert.equal(version.release,manifest.release);
});

test("production accepts only the official host and a publishable key",async()=>{
 assert.equal((await worker.fetch(new Request("https://candidate.workers.dev/"),env)).status,421);
 assert.equal((await dispatch("/ads-dashboard/config.js",{...env,PRODUCTION_PUBLISHABLE:"sb_secret_never_serve"})).status,503);
 const config=await (await dispatch("/ads-dashboard/config.js")).text();
 assert.match(config,/ihxhdvyzyonphrrufhdw/);
 assert.match(config,/"staging":false/);
 assert.doesNotMatch(config,/ajkxaivtcwsefazfyqfm|sb_secret/);
});

test("production retains deployed marketing and SEO assets byte-for-byte",async()=>{
 const workspace=fileURLToPath(new URL("../..",import.meta.url));
 for(const file of ["marketing.js","marketing-config.js","robots.txt","sitemap.xml"]){
  const response=await dispatch("/"+file);
  const expected=execFileSync("git",["-C",workspace,"show",manifest.productionBaseline+":"+file]);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),expected);
 }
});

test("production keeps non-public media authenticated and blocks internal assets",async()=>{
 assert.equal((await dispatch("/ads-dashboard/properties/private-media?path=sample/cover.jpg")).status,401);
 assert.equal((await dispatch("/_safwat/dashboard/index.html")).status,404);
 assert.equal((await dispatch("/__staging/login")).status,404);
 const template=await dispatch("/ads-dashboard/properties/editor-template");
 assert.equal(template.headers.get("content-type"),"text/plain; charset=utf-8");
});
