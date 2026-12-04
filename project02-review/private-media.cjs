const {randomUUID}=require("node:crypto");

const privateHeaders={
 "cache-control":"private, no-store, max-age=0",
 "vary":"Authorization",
 "x-content-type-options":"nosniff",
};
const failure=status=>new Response(null,{status,headers:privateHeaders});
const validPath=/^[a-z0-9][a-z0-9-]{0,79}\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp|mp4|webm)$/i;
const contentTypes=new Set(["image/jpeg","image/png","image/webp","video/mp4","video/webm"]);

async function privateMedia(request,{url,publishableKey},upstream=fetch){
 if(!["GET","HEAD"].includes(request.method))return failure(405);
 const authorization=request.headers.get("authorization");
 if(!authorization?.startsWith("Bearer "))return failure(401);
 const path=new URL(request.url).searchParams.get("path")??"";
 if(!validPath.test(path))return failure(400);
 const auth={apikey:publishableKey,authorization};
 const signal=AbortSignal.any([request.signal,AbortSignal.timeout(25000)]);
 try{
  const role=await upstream(new URL("/rest/v1/rpc/safwat_v2_access_role",url),{
   method:"POST",headers:{...auth,"content-type":"application/json"},
   body:"{}",redirect:"error",cache:"no-store",signal,
  });
  if(!role.ok)return failure(role.status===401?401:503);
  if(await role.json()!=="OWNER_ADMIN")return failure(403);
  const endpoint=new URL("/storage/v1/object/authenticated/safwat-property-media/"+path,url);
  endpoint.searchParams.set("review_read",randomUUID());
  const headers={...auth,"cache-control":"no-cache, no-store"};
  const range=request.headers.get("range");
  if(range)headers.range=range;
  const media=await upstream(endpoint,{method:request.method,headers,cache:"no-store",redirect:"error",signal});
  if(!media.ok){
   await media.body?.cancel();
   return failure([400,404].includes(media.status)?404:media.status===416?416:503);
  }
  const type=media.headers.get("content-type")?.split(";")[0];
  if(!contentTypes.has(type)){await media.body?.cancel();return failure(502);}
  const output=new Headers({...privateHeaders,"content-type":type});
  for(const name of ["content-length","content-range","accept-ranges"]){
   const value=media.headers.get(name);
   if(value)output.set(name,value);
  }
  return new Response(media.body,{status:media.status,headers:output});
 }catch{return failure(503);}
}
module.exports={privateMedia};
