const TUS_VERSION = "1.0.0";
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
const CHUNK_BYTES = 6 * 1024 * 1024;
const attemptLimit = 2;
const encode = value => btoa(String.fromCharCode(...new TextEncoder().encode(value)));
const offsetHeader = response => {
 const value = response.headers.get("upload-offset");
 return value === null ? NaN : Number(value);
};
const checkOffset = (offset,file) => {
 if(!Number.isSafeInteger(offset)||offset<0||offset>file.size) throw Error("إزاحة الرفع غير صالحة.");
 return offset;
};
function endpointFor(config){
 const api = new URL(config.url);
 const hostname = api.hostname.endsWith(".supabase.co") ? api.hostname.replace(/\.supabase\.co$/,".storage.supabase.co") : api.hostname;
 api.hostname = hostname;
 return new URL("/storage/v1/upload/resumable/sign",api);
}
function allowedSessionUrl(location,endpoint,config) {
 const target=new URL(location,endpoint);
 if(![endpoint.origin,new URL(config.url).origin].includes(target.origin)||target.protocol!=="https:"||target.username||target.password||target.hash||target.search||!target.pathname.startsWith(endpoint.pathname+"/")) throw Error("رابط جلسة الرفع غير صالح.");
 return target;
}
async function signedHeaders({bucket,path,config,session,signal}){
 const token=await session();
 signal.throwIfAborted();
 if(!token)throw Error("انتهت جلسة الإدارة؛ أعد تسجيل الدخول.");
 const object=[bucket,...path.split("/")].map(encodeURIComponent).join("/");
 const response=await fetch(new URL("/storage/v1/object/upload/sign/"+object,config.url),{
  method:"POST",headers:{authorization:"Bearer "+token,apikey:config.publishableKey,"content-type":"application/json"},
  body:"{}",signal,redirect:"error",referrerPolicy:"no-referrer",cache:"no-store",
 });
 if(!response.ok)throw Error("لم يُصرّح برفع هذا الملف ("+response.status+").");
 const data=await response.json();
 const signature=data.token||(data.url&&new URL(data.url,config.url).searchParams.get("token"));
 if(typeof signature!=="string"||!signature)throw Error("لم يرجع التخزين تصريح رفع صالحًا.");
 return {apikey:config.publishableKey,"x-signature":signature,"tus-resumable":TUS_VERSION};
}
export async function abandonMediaTransfer({transfer,bucket,config,session,sessionSignal}){
 if(!transfer?.url)return;
 sessionSignal.throwIfAborted();
 const endpoint=endpointFor(config);
 const url=allowedSessionUrl(transfer.url,endpoint,config);
 const signal=AbortSignal.any([sessionSignal,AbortSignal.timeout(15000)]);
 const headers=await signedHeaders({bucket,path:transfer.path,config,session,signal});
 const response=await fetch(url,{method:"DELETE",headers,signal,redirect:"error",referrerPolicy:"no-referrer",cache:"no-store"});
 if(![204,404,410].includes(response.status))throw Error("تعذر إلغاء الرفع. الملف ما زال معلقًا؛ حاول الإلغاء مجددًا.");
 transfer.url=null;
}
export async function sendMedia({file,transfer,bucket,config,session,display,requestResume,sessionSignal,checkpoint=async()=>{}}){
 if(!file.size || file.size>MAX_MEDIA_BYTES) throw Error("حجم الملف خارج النطاق المسموح.");
 const endpoint=endpointFor(config);
 let failures=0, paused=false, request;
 const pause=()=>{paused=true;request?.abort();};
 const send=async(method,url,{headers={},body}={})=>{
  sessionSignal.throwIfAborted();
  request=new AbortController();
  const signal=AbortSignal.any([request.signal,sessionSignal,AbortSignal.timeout(30000)]);
  const base=await signedHeaders({bucket,path:transfer.path,config,session,signal});
  return fetch(url,{method,headers:{...base,...headers},body,signal,redirect:"error",referrerPolicy:"no-referrer",cache:"no-store"});
 };
 while(true){
  try{
   if(!transfer.url){
    display({file,offset:0,state:"starting",pause});
    const metadata=Object.entries({bucketName:bucket,objectName:transfer.path,contentType:file.type,cacheControl:"3600"}).map(([key,value])=>key+" "+encode(value)).join(",");
    const created=await send("POST",endpoint,{headers:{"upload-length":String(file.size),"upload-metadata":metadata}});
    if(created.status!==201) throw Error("رفض التخزين بدء الرفع ("+created.status+").");
    const location=created.headers.get("location");
    if(!location) throw Error("التخزين لم يرجع رابط جلسة.");
    transfer.url=allowedSessionUrl(location,endpoint,config);
    await checkpoint(transfer);
   }
   transfer.url=allowedSessionUrl(transfer.url,endpoint,config);
   const head=await send("HEAD",transfer.url);
   if([404,410].includes(head.status)){
    transfer.url=null;
    transfer.offset=0;
    await checkpoint(transfer);
    throw Error("انتهت جلسة الرفع. أعد المحاولة.");
   }
   if(!head.ok) throw Error("تعذرت قراءة موضع الاستئناف ("+head.status+").");
   transfer.offset=checkOffset(offsetHeader(head),file);
   await checkpoint(transfer);
   while(transfer.offset<file.size){
    display({file,offset:transfer.offset,state:"uploading",pause});
    if(paused) throw Error("تم إيقاف الرفع.");
    const end=Math.min(transfer.offset+CHUNK_BYTES,file.size);
    const result=await send("PATCH",transfer.url,{body:file.slice(transfer.offset,end),headers:{"content-type":"application/offset+octet-stream","upload-offset":String(transfer.offset)}});
    if(result.status!==204) throw Error("تعذر إرسال الجزء ("+result.status+").");
    const confirmed=checkOffset(offsetHeader(result),file);
    if(confirmed!==end) throw Error("لم يؤكد التخزين اكتمال الجزء.");
    transfer.offset=confirmed;
    await checkpoint(transfer);
    failures=0;
   }
   transfer.complete=true;
   await checkpoint(transfer);
   display({file,offset:file.size,state:"complete"});
   return transfer.path;
  }catch(error){
   sessionSignal.throwIfAborted();
   const transient=error instanceof TypeError||["AbortError","TimeoutError"].includes(error.name);
   if(!paused&&transient&&failures++<attemptLimit) continue;
   const message=paused?"الرفع متوقف مؤقتًا.":transient?"انقطع الاتصال أثناء الرفع.":error.message;
   await requestResume({file,offset:transfer.offset||0,message});
   paused=false;
   failures=0;
  }
 }
}
