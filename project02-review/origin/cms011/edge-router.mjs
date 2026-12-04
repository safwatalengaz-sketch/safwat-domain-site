import { landing,landingPath,mediaFiles,reserved } from "../cms01/render.mjs";

const paths=new Set(["/","/works/","/apartments/","/buildings/"]);
const slugPattern=/^[a-z0-9][a-z0-9-]{0,79}$/;
const propertyPathPattern=/^\/properties\/([a-z0-9][a-z0-9-]{0,79})(?:\/media\/([a-zA-Z0-9.-]+))?\/?$/;
export function publishedPropertyPath(pathname) {
  const match=propertyPathPattern.exec(pathname);
  if (!match || reserved.has(match[1]) || match[2]==="." || match[2]==="..") return null;
  return {slug:match[1],filename:match[2]};
}
const noStore={"cache-control":"no-store","x-content-type-options":"nosniff"};
const fields="slug,title,kind,location,reference,description,price,area,license,inquiry,features,map_url,transaction_type,cover,photos,videos,posters,details,video_details,published,published_at";
const reply=(status,body,headers={})=>new Response(body,{status,headers:{...noStore,...headers}});
const hopHeader="x-safwat-origin-hop";

async function readOrigin(request,upstream) {
  const headers=new Headers(request.headers);
  headers.set(hopHeader,"1");
  const response=await upstream(new Request(request,{headers,redirect:"manual"}));
  const location=response.headers.get("location");
  if(response.status>=300&&response.status<400&&location){
    const target=new URL(location,request.url);
    const source=new URL(request.url);
    target.hash="";
    source.hash="";
    if(target.href===source.href)return reply(508,null);
  }
  return response;
}

export async function route(request,env,upstream=fetch) {
  if(request.headers.has(hopHeader))return reply(508,null);
  const url=new URL(request.url), p=url.pathname;
  const normalized=p.endsWith("/")?p:p+"/";
  const detail=publishedPropertyPath(p);
  const feed=p==="/cms01-feed.json";
  const requestedSlug=feed ? url.searchParams.get("slug") : detail?.slug;
  if(p.startsWith("/cms01-local/")||/\/(sdk-fixture|measurement)\.m?js$/.test(p))return reply(404,null);
  // These two immutable artifacts are prepared by the Flutter Web build stage.
  if (p==="/cms01-build.js"||p==="/cms01-bootstrap.js") {
    return readOrigin(request,upstream);
  }
  if(!feed&&!detail){
    const original=await readOrigin(request,upstream);
    if(request.method!=="GET"||!paths.has(normalized)||!original.ok||!original.headers.get("content-type")?.includes("text/html"))return original;
    const html=(await original.text()).replace(/<script src="[^"]*bootstrap[^"]*"/,'<script src="/cms01-bootstrap.js"');
    const headers=new Headers(original.headers);
    for(const key of ["content-length","content-encoding","etag","last-modified"])headers.delete(key);
    headers.set("cache-control","no-store");
    return new Response(html,{status:original.status,headers});
  }
  if(!["GET","HEAD"].includes(request.method))return reply(405,null,{allow:"GET, HEAD"});
  if(feed&&requestedSlug!==null&&(!slugPattern.test(requestedSlug)||reserved.has(requestedSlug)))return reply(404,null);
  if(!env.SUPABASE_URL||!env.SUPABASE_PUBLISHABLE_KEY)return reply(503,null);
  const api=new URL("/rest/v1/safwat_property_listings",env.SUPABASE_URL);
  api.search=new URLSearchParams({select:fields,published:"eq.true",order:"published_at.desc,slug.asc",limit:requestedSlug?"1":"1000"});
  if(requestedSlug)api.searchParams.set("slug","eq."+requestedSlug);
  const auth={apikey:env.SUPABASE_PUBLISHABLE_KEY};
  try{
    const result=await upstream(api,{headers:auth,redirect:"error"});
    if(!result.ok)return reply(503,null);
    const rows=(await result.json()).filter(r=>r.published&&slugPattern.test(r.slug)&&!reserved.has(r.slug)&&r.cover&&r.license&&r.description);
    const head=request.method==="HEAD";
    if(feed)return reply(200,head?null:JSON.stringify(rows),{"content-type":"application/json"});
    const record=rows.find(r=>r.slug===detail.slug);
    if(!record)return reply(404,null);
    if(!detail.filename){
      return reply(200,head?null:landing(record,env.CANONICAL_ORIGIN||url.origin),{"content-type":"text/html; charset=utf-8"});
    }
    const file=detail.slug+"/"+detail.filename;
    if(!mediaFiles(record).includes(file))return reply(404,null);
    const sign=await upstream(new URL("/storage/v1/object/sign/safwat-property-media/"+file,env.SUPABASE_URL),
      {method:"POST",headers:{...auth,"content-type":"application/json"},body:JSON.stringify({expiresIn:60}),redirect:"error"});
    if(!sign.ok)return reply(sign.status===404?404:503,null);
    const token=(await sign.json()).signedURL;
    if(typeof token!=="string"||!token.startsWith("/object/sign/safwat-property-media/"))return reply(503,null);
    const range=request.headers.get("range");
    const obj=await upstream(new URL("/storage/v1"+token,env.SUPABASE_URL),{method:request.method,headers:range?{range}:{},redirect:"error"});
    if(obj.status===416&&range){
      const unsatisfied=obj.headers.get("content-range");
      const headers=unsatisfied&&/^bytes \*\/\d+$/.test(unsatisfied)
        ? {"content-range":unsatisfied}
        : {};
      return reply(416,null,headers);
    }
    if(!obj.ok)return reply(obj.status===404?404:503,null);
    const headers=new Headers(noStore);
    for(const key of ["content-type","content-length","content-range","accept-ranges"]){
      if(obj.headers.has(key))headers.set(key,obj.headers.get(key));
    }
    if(!/^(image|video)\//.test(headers.get("content-type")??""))return reply(503,null);
    return new Response(head?null:obj.body,{status:obj.status,headers});
  }catch{return reply(503,null);}
}
export default {fetch:route};
