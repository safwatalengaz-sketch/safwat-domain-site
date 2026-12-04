import assert from "node:assert/strict";
import test from "node:test";
import { publishedPropertyPath, route } from "./origin/cms011/edge-router.mjs";

const host="https://review.example";
const env={SUPABASE_URL:"https://staging.example",SUPABASE_PUBLISHABLE_KEY:"test-key"};
const request=(pathname,options)=>new Request(host+pathname,options);
const slug="3-safwat-new-listing";
const listing={slug,title:"عرض تجريبي",description:"وصف تجريبي",cover:slug+"/cover.jpg",license:"TEST",published:true};

test("database-compatible slugs are routed without a QA prefix",()=>{
 assert.deepEqual(publishedPropertyPath("/properties/"+slug+"/"),{slug,filename:undefined});
 assert.equal(publishedPropertyPath("/properties/9"+"a".repeat(79)).slug.length,80);
 assert.equal(publishedPropertyPath("/properties/9"+"a".repeat(80)),null);
 assert.equal(publishedPropertyPath("/properties/mb-254/"),null);
 assert.equal(publishedPropertyPath("/properties/listings/"),null);
 assert.equal(publishedPropertyPath("/properties/"+slug+"/media/cover.jpg/extra"),null);
});

test("published detail requires published row and uses correct canonical URL",async()=>{
 const response=await route(request("/properties/"+slug+"/"),env,async url=>{
  assert.equal(url.origin,env.SUPABASE_URL);
  assert.equal(url.searchParams.get("published"),"eq.true");
  assert.equal(url.searchParams.get("slug"),"eq."+slug);
  return Response.json([listing]);
 });
 assert.equal(response.status,200);
 assert.ok((await response.text()).includes(host+"/properties/"+slug+"/"));
 for(const rows of [[],[{...listing,published:false}],[{...listing,license:null}]]){
  const hidden=await route(request("/properties/"+slug+"/"),env,async()=>Response.json(rows));
  assert.equal(hidden.status,404);
 }
});

test("legacy page and unlisted media retain separate access boundaries",async()=>{
 const legacy=await route(request("/properties/mb-254/"),env,async req=>{
  assert.equal(new URL(req.url).pathname,"/properties/mb-254/");
  return new Response("legacy");
 });
 assert.equal(await legacy.text(),"legacy");
 let calls=0;
 const media=await route(request("/properties/"+slug+"/media/other.jpg"),env,async()=>{
  calls++;
  return Response.json([listing]);
 });
 assert.equal(media.status,404);
 assert.equal(calls,1);
});
