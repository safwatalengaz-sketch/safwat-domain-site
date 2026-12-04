const assert = require("node:assert/strict");
const test = require("node:test");
const {privateMedia} = require("./private-media.cjs");

const origin = "https://review.invalid";
const config = {url:"https://stage.invalid",publishableKey:"public"};
const path = "/ads-dashboard/properties/private-media?path=sample%2Fcover.jpg";
const auth = {authorization:"Bearer test"};
const request = headers => new Request(origin+path,{headers});

test("revalidates the same private URL after revocation before requesting bytes", async () => {
 let role="OWNER_ADMIN";
 const reads=[];
 const provider=async (url,options)=>{
  if (url.pathname.startsWith("/rest/")) return Response.json(role);
  reads.push({url,options});
  return new Response("test",{headers:{"content-type":"image/jpeg"}});
 };
 const first=await privateMedia(request(auth),config,provider);
 assert.equal(first.status,200);
 assert.equal(await first.text(),"test");
 assert.equal(first.headers.get("cache-control"),"private, no-store, max-age=0");
 assert.equal(first.headers.get("vary"),"Authorization");
 role=null;
 const revoked=await privateMedia(request(auth),config,provider);
 assert.equal(revoked.status,403);
 assert.equal(reads.length,1);
 assert.equal(reads[0].options.cache,"no-store");
 assert.ok(reads[0].url.searchParams.get("review_read"));
});

test("blocks anonymous and traversal before contacting provider", async () => {
 const provider=()=>assert.fail("Provider must not be called");
 assert.equal((await privateMedia(request({}),config,provider)).status,401);
 const bad=new Request(origin+"/private-media?path=sample%2F..%2Fcover.jpg",{headers:auth});
 assert.equal((await privateMedia(bad,config,provider)).status,400);
});
