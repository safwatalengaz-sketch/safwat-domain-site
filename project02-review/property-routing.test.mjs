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

test("published video preserves provider byte-range and HEAD semantics",async()=>{
 const file=slug+"/tour.mp4";
 const pathname="/properties/"+slug+"/media/tour.mp4";
 const published={...listing,videos:[file]};
 const mock=async (url,options)=>{
  if(url.pathname.startsWith("/rest/v1/")) return Response.json([published]);
  if(url.pathname.includes("/object/sign/")&&options.method==="POST"){
   assert.ok(url.pathname.endsWith("/"+file));
   return Response.json({signedURL:"/object/sign/safwat-property-media/"+file+"?token=fixture"});
  }
  assert.ok(url.pathname.endsWith("/"+file));
  assert.ok(!options.headers.apikey);
  if(options.method==="HEAD"){
   return new Response(null,{status:200,headers:{"content-type":"video/mp4","content-length":"8","accept-ranges":"bytes"}});
  }
  if(options.headers.range==="bytes=2-5"){
   return new Response("cdef",{status:206,headers:{"content-type":"video/mp4","content-length":"4","content-range":"bytes 2-5/8","accept-ranges":"bytes"}});
  }
  assert.equal(options.headers.range,"bytes=40-");
  return new Response("invalid range",{status:416,headers:{"content-range":"bytes */8"}});
 };
 const partial=await route(request(pathname,{headers:{range:"bytes=2-5"}}),env,mock);
 assert.equal(partial.status,206);
 assert.equal(partial.headers.get("content-range"),"bytes 2-5/8");
 assert.equal(await partial.text(),"cdef");
 const head=await route(request(pathname,{method:"HEAD"}),env,mock);
 assert.equal(head.status,200);
 assert.equal(head.headers.get("content-length"),"8");
 assert.equal(await head.text(),"");
 const rejected=await route(request(pathname,{headers:{range:"bytes=40-"}}),env,mock);
 assert.equal(rejected.status,416);
 assert.equal(rejected.headers.get("content-range"),"bytes */8");
 assert.equal(await rejected.text(),"");
});
