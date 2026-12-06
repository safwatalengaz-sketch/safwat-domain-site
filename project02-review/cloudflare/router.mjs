import {assembledVideo} from "./video.mjs";
import {route,publishedPropertyPath} from "../origin/cms011/edge-router.mjs";
import privateGateway from "../private-media.cjs";

const privateMediaPath="/ads-dashboard/properties/private-media";
const front=new Set(["dashboard.js","review.css","format.js","pagination.js"]);
const spa=new Set(["/","/works","/apartments","/buildings","/properties","/tours","/about","/contact","/privacy"]);
const frozen=new Set(["/properties/listings","/properties/mb-254","/properties/mb-246","/properties/king-fahd-building","/villas/ranouna-200"]);
const brandFiles=new Set(["apple-touch","icon-192","icon-512","maskable-512","favicon","share"].map(name=>"/brand/pwa-61/"+name+".png"));
const officialOrigin="https://safwatalengaz.com";
const apiJs="text/javascript; charset=utf-8";
export function createRouter({manifest, supabaseUrl, siteOrigin, publishableKey, guard, production=false}){
const candidateHeaders={
 "x-safwat-release":manifest.release,
 "x-safwat-worker-adapter":manifest.adapter,
 "x-content-type-options":"nosniff",
 ...(!production&&{"x-robots-tag":"noindex, nofollow"}),
 "cache-control":"private, no-store",
 "referrer-policy":"strict-origin-when-cross-origin",
 "content-security-policy":"block-all-mixed-content; object-src 'none'; frame-ancestors 'self'",
};
function protectedResponse(response,head=false,privatePage=false){
 const headers=new Headers(candidateHeaders);
 if(privatePage)headers.set("x-robots-tag","noindex, nofollow");
 for(const key of ["content-type","content-range","content-length","content-encoding","accept-ranges","location","vary"]){
  if(response.headers.has(key))headers.set(key,response.headers.get(key));
 }
 return new Response(head?null:response.body,{status:response.status,headers});
}
const deny=status=>protectedResponse(new Response(null,{status}));
const rejectBeforeAccess=status=>new Response(null,{status,headers:{"cache-control":"private, no-store","x-robots-tag":"noindex, nofollow"}});

return {
 async fetch(request,env){
  const url=new URL(request.url),head=request.method==="HEAD";
  const origin=siteOrigin(env);
  if(url.protocol!=="https:"||url.origin!==origin)return rejectBeforeAccess(421);
  if((request.method==="GET"||head)&&["/ads-dashboard/","/ads-dashboard/index.html"].includes(url.pathname)&&
   (url.pathname.endsWith("/index.html")||url.searchParams.get("view")==="legacy")){
   url.searchParams.delete("view");
   return protectedResponse(new Response(null,{status:307,headers:{location:"/ads-dashboard/"+url.search}}));
  }
  if((request.method==="GET"||head)&&/^\/ads-dashboard\/properties(?:\/index\.html|\/)?$/.test(url.pathname)){
   const query=new URLSearchParams({tab:"properties"});
   for(const field of ["edit","delete"]){
    const value=url.searchParams.get(field);
    if(value)query.set(field,value);
   }
   return protectedResponse(new Response(null,{status:307,headers:{location:"/ads-dashboard/?"+query}}));
  }
  const gate=await guard?.(request,env,url);
  if(gate)return gate;
  if(!["GET","HEAD"].includes(request.method))return deny(405);
  const key=publishableKey(env);
  if(!key||!env.ASSETS)return deny(503);
  function served(response,publicBrand=false){
   const result=protectedResponse(response,head,/^\/(?:ads-dashboard|account)(?:\/|$)/.test(url.pathname));
   if(production&&publicBrand&&result.status===200)result.headers.set("cache-control","public, max-age=31536000, immutable");
   return result;
  }
  function asset(path,method=request.method,range=request.headers.get("range")){
   const target=new URL("/"+path,url.origin);
   return env.ASSETS.fetch(new Request(target,{method,headers:range?{range}:{}}));
  }
  try{
   const pathname=decodeURIComponent(url.pathname);
   if(pathname.startsWith("/_safwat/")||pathname.includes("\\")||pathname.includes("//")||pathname.split("/").some(part=>part.startsWith(".")))return deny(404);
   if(pathname==="/__release.json"){
    return served(Response.json({release:manifest.release,environment:manifest.environment,adapter:manifest.adapter}));
   }
   if(pathname===privateMediaPath)return served(await privateGateway.privateMedia(request,{url:supabaseUrl,publishableKey:key}));
   if(pathname==="/ads-dashboard/properties/editor-template"){
    const template=await asset("ads-dashboard/properties/index.html");
    return served(new Response(template.body,{status:template.status,headers:{"content-type":"text/plain; charset=utf-8"}}));
   }
   if(pathname==="/company-settings.json"){
    const response=await fetch(supabaseUrl+"/rest/v1/rpc/safwat_public_company_config",{
     method:"POST",headers:{apikey:key,"content-type":"application/json"},body:"{}",
     redirect:"error",signal:AbortSignal.timeout(3000),
    });
    if(!response.ok)return deny(503);
    return served(Response.json(await response.json()));
   }
   if(pathname==="/ads-dashboard/config.js"){
    const config=JSON.stringify({url:supabaseUrl,publishableKey:key,staging:!production,privateMediaPath});
    return served(new Response("const SAFWAT_CONFIG="+config+";window.WEB031_CONFIG=SAFWAT_CONFIG;",{headers:{"content-type":apiJs}}));
   }
   const property=publishedPropertyPath(pathname);
   if(pathname==="/ads-dashboard"||frozen.has(pathname)||property&&!property.filename&&!pathname.endsWith("/")){
    return served(new Response(null,{status:308,headers:{location:pathname+"/"+url.search}}));
   }
   if(pathname==="/cms01-feed.json"||property){
    return served(await route(request,{SUPABASE_URL:supabaseUrl,SUPABASE_PUBLISHABLE_KEY:key,CANONICAL_ORIGIN:origin}));
   }
   const video=manifest.large[pathname];
   if(video)return served(assembledVideo(request,video,chunk=>asset(chunk,"GET",null)));
   const short=pathname.replace(/^\/ads-dashboard\//,"");
   let target=spa.has(pathname.replace(/\/$/,"")||"/")?"index.html":pathname.slice(1)+(pathname.endsWith("/")?"index.html":"");
   if(front.has(short)||pathname==="/ads-dashboard/")target="_safwat/dashboard/"+(front.has(short)?short:"index.html");
   if(pathname.startsWith("/assets/"))target="cms012-flutter"+pathname;
   const response=await asset(target);
   if(target==="index.html"&&response.ok&&!head){
    const canonical=officialOrigin+(pathname.replace(/\/$/,"")||"/");
    const html=(await response.text()).replace(
      /(<link rel="canonical" href="|<meta property="og:url" content=")https:\/\/safwatalengaz\.com\//g,
      (_,prefix)=>prefix+canonical
    );
    return served(new Response(html,{headers:{"content-type":"text/html; charset=utf-8"}}));
   }
   if(pathname==="/manifest.json"&&response.ok)return served(new Response(response.body,{headers:{"content-type":"application/manifest+json; charset=utf-8"}}));
   if(pathname==="/pwa-worker.js"&&response.ok)return served(new Response(response.body,{headers:{"content-type":apiJs}}));
   return served(response,brandFiles.has(pathname)&&!url.search&&response.headers.get("content-type")==="image/png");
  }catch{return deny(503);}
 },
};
}
