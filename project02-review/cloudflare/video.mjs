function selection(range,length){
 if(!range)return {start:0,end:length-1,status:200};
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!match||(!match[1]&&!match[2]))return null;
 const suffix=match[1]==="";
 const first=Number(match[1]), last=Number(match[2]);
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||(suffix&&last===0))return null;
 const start=suffix?Math.max(0,length-last):first;
 const end=!suffix&&match[2]?Math.min(last,length-1):length-1;
 return start<=end?{start,end,status:206}:null;
}

export function assembledVideo(request,asset,fetchAsset){
 const range=selection(request.headers.get("range"),asset.length);
 const headers={"accept-ranges":"bytes","content-type":asset.type};
 if(!range)return new Response(null,{status:416,headers:{...headers,"content-range":"bytes */"+asset.length}});
 const {start,end,status}=range;
 headers["content-length"]=String(end-start+1);
 if(status===206)headers["content-range"]="bytes "+start+"-"+end+"/"+asset.length;
 if(request.method==="HEAD")return new Response(null,{status,headers});
 const chunks=asset.chunks.filter(c=>c.start<=end&&c.start+c.length>start);
 let cursor=0;
 const stream=new ReadableStream({
  async pull(controller){
   const chunk=chunks[cursor++];
   if(!chunk){controller.close();return;}
   const response=await fetchAsset(chunk.name);
   if(!response.ok)throw Error("Video segment unavailable");
   const bytes=new Uint8Array(await response.arrayBuffer());
   if(bytes.byteLength!==chunk.length)throw Error("Invalid video segment length");
   const from=Math.max(0,start-chunk.start);
   const until=Math.min(chunk.length,end-chunk.start+1);
   controller.enqueue(bytes.subarray(from,until));
  },
 });
 return new Response(stream,{status,headers});
}

