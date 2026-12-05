const {createServer:createHttpServer}=require("node:http");
const {createServer}=require("node:https");
const {readFileSync}=require("node:fs");
const {readFile}=require("node:fs/promises");
const {pathToFileURL}=require("node:url");
const {resolve,relative,extname}=require("node:path");
const {Readable}=require("node:stream");
const manifest=require("./RELEASE_MANIFEST.json");
const {privateMedia}=require("./private-media.cjs");
const staging="https://ajkxaivtcwsefazfyqfm.supabase.co", publishableKey=process.env.STAGING_PUBLISHABLE;
if(!publishableKey)throw Error("Configure the staging publishable key in the authorized launcher.");
function reviewPort(name, fallback){
 const value=Number(process.env[name]||fallback);
 if(!Number.isInteger(value)||value<1024||value>65535)throw Error("Invalid loopback port: "+name);
 return value;
}
const port=reviewPort("SAFWAT_HTTPS_PORT",8898);
const redirectPort=reviewPort("SAFWAT_HTTP_PORT",8899);
if(port===redirectPort)throw Error("The HTTPS and redirect ports must differ.");
const origin="https://localhost:"+port;
const canonicalURL=new URL(process.env.SAFWAT_REVIEW_ORIGIN||origin);
if(canonicalURL.protocol!=="https:"||canonicalURL.href!==canonicalURL.origin+"/")throw Error("Configure a bare HTTPS review origin.");
const certDirectory=process.env.SAFWAT_TLS_DIRECTORY;
if(!certDirectory)throw Error("Configure the trusted review certificate directory.");
const tls={key:readFileSync(resolve(certDirectory,"site-key.pem")),cert:readFileSync(resolve(certDirectory,"site.pem")),minVersion:"TLSv1.2"};
const root=resolve(__dirname,"origin"),dashboard=resolve(__dirname,"dashboard");
const routing=import(pathToFileURL(resolve(root,"cms011/edge-router.mjs")));
const config=JSON.stringify({url:staging,publishableKey,staging:true,privateMediaPath:"/ads-dashboard/properties/private-media"});
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json",".wasm":"application/wasm",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".svg":"image/svg+xml",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf",".webm":"video/webm",".mp4":"video/mp4",".wav":"audio/wav"};
const front=new Set(["dashboard.js","review.css","format.js","pagination.js"]);
const website=new Set(["/","/works","/apartments","/buildings","/properties","/tours","/about","/contact","/privacy"]);
const frozen=new Set(["/properties/listings","/properties/mb-254","/properties/mb-246","/properties/king-fahd-building","/villas/ranouna-200"]);
const server=createServer(tls,async(req,res)=>{
 if(req.headers.host!==new URL(origin).host) return res.writeHead(421).end();
 res.setHeader("x-safwat-release",manifest.release);
 res.setHeader("x-content-type-options","nosniff");
 res.setHeader("x-robots-tag","noindex, nofollow");
 res.setHeader("cache-control","no-store");
 res.setHeader("referrer-policy","strict-origin-when-cross-origin");
 res.setHeader("content-security-policy","block-all-mixed-content; object-src 'none'; frame-ancestors 'self'");
 try{
  const local=new URL(req.url,origin),pathname=decodeURIComponent(local.pathname);
  if(!["GET","HEAD"].includes(req.method)||!pathname.startsWith("/")||pathname.includes("\\")||pathname.split("/").some(p=>p.startsWith(".")))return res.writeHead(400).end();
  if(pathname==="/__release.json")return res.writeHead(200,{"content-type":mime[".json"]}).end(JSON.stringify({release:manifest.release,environment:manifest.environment}));
  if(pathname==="/ads-dashboard/properties/editor-template"){
   const template=await readFile(resolve(root,"ads-dashboard/properties/index.html"));
   return res.writeHead(200,{"content-type":"text/plain; charset=utf-8"}).end(req.method==="HEAD"?undefined:template);
  }
  if(pathname==="/ads-dashboard/properties/private-media"){
   const request=new Request(local,{method:req.method,headers:req.headers});
   const response=await privateMedia(request,{url:staging,publishableKey});
   res.writeHead(response.status,Object.fromEntries(response.headers));
   return response.body?Readable.fromWeb(response.body).pipe(res):res.end();
  }
  const {route,publishedPropertyPath}=await routing;
  const property=publishedPropertyPath(pathname);
  if(pathname==="/cms01-feed.json"||property){
   const requestUrl=new URL(local.pathname+local.search,origin);
   if(property&&!property.filename&&!pathname.endsWith("/"))return res.writeHead(308,{location:requestUrl.pathname+"/"+requestUrl.search}).end();
   const response=await route(new Request(requestUrl,{method:req.method,headers:req.headers}),{SUPABASE_URL:staging,SUPABASE_PUBLISHABLE_KEY:publishableKey,CANONICAL_ORIGIN:canonicalURL.origin});
   res.writeHead(response.status,Object.fromEntries(response.headers));
   return response.body?Readable.fromWeb(response.body).pipe(res):res.end();
  }
  if(pathname==="/ads-dashboard/config.js")return res.writeHead(200,{"content-type":mime[".js"]}).end("const SAFWAT_CONFIG="+config+";window.WEB031_CONFIG=SAFWAT_CONFIG;");
  if(pathname==="/ads-dashboard")return res.writeHead(308,{location:"/ads-dashboard/"+local.search}).end();
  if(frozen.has(pathname))return res.writeHead(308,{location:pathname+"/"+local.search}).end();
  const short=pathname.replace(/^\/ads-dashboard\//,""), dest=website.has(pathname.replace(/\/$/,"")||"/")?"index.html":pathname.slice(1)+(pathname.endsWith("/")?"index.html":"");
  const legacy=local.searchParams.get("tab")==="website"||local.searchParams.get("view")==="legacy";
  let target=root,rel=dest;
  if(front.has(short)||pathname==="/ads-dashboard/"&&!legacy){target=dashboard;rel=front.has(short)?short:"index.html";}
  if(pathname.startsWith("/assets/"))rel="cms012-flutter"+pathname;
  const file=resolve(target,rel);
  if(relative(target,file).startsWith(".."))return res.writeHead(400).end();
  const content=await readFile(file);
  const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range??"");
  const contentType=mime[extname(file)]||"application/octet-stream";
  if(range&&(range[1]||range[2])){
   const last=content.length-1;
   const start=range[1]?Number(range[1]):Math.max(0,content.length-Number(range[2]));
   const end=range[1]&&range[2]?Math.min(last,Number(range[2])):last;
   if(start>end){
    res.writeHead(416,{"accept-ranges":"bytes","content-range":"bytes */"+content.length});
    return res.end();
   }
   res.writeHead(206,{"content-type":contentType,"accept-ranges":"bytes","content-range":`bytes ${start}-${end}/${content.length}`,"content-length":end-start+1});
   return res.end(req.method==="HEAD"?null:content.subarray(start,end+1));
  }
  res.writeHead(200,{"content-type":contentType,"accept-ranges":"bytes","content-length":content.length});
  res.end(req.method==="HEAD"?null:content);
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
server.listen(port,"127.0.0.1",()=>console.log("WEB-T04 "+origin+" "+manifest.release));
createHttpServer((req,res)=>{
 if(req.headers.host!=="localhost:"+redirectPort||!["GET","HEAD"].includes(req.method)||!req.url?.startsWith("/")||req.url.startsWith("//")||req.url.includes("\\"))return res.writeHead(400).end();
 res.writeHead(308,{location:origin+req.url,"cache-control":"no-store"}).end();
}).listen(redirectPort,"127.0.0.1");
