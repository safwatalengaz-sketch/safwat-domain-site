const pageSize = 500;
const maxPages = 40;

export async function readPages(rpc, name, query, fields, {
 signal, rowsPerPage = pageSize, limit = maxPages
} = {}) {
 if (!Number.isInteger(rowsPerPage)||rowsPerPage<1||rowsPerPage>pageSize ||
     !Number.isInteger(limit)||limit<1||limit>maxPages) throw Error("Invalid page bounds");
 const rows=[],seen=new Set();
 let after={};
 try {
  for(let i=0;i<limit;i++){
   const page=await rpc(name,{...query,...after,page_size:rowsPerPage},signal);
   if(!Array.isArray(page)||page.length>rowsPerPage+1)throw Error("Invalid page shape");
   const complete=page.length<=rowsPerPage;
   const keys=page.slice(0,rowsPerPage).map(row=>fields.map(([,column])=>row[column]));
   const serialized=keys.map(key=>JSON.stringify(key));
   if(keys.some(key=>key.some(value=>typeof value!=="string"))||
      serialized.some(key=>seen.has(key))||new Set(serialized).size!==serialized.length)
    throw Error("Invalid, repeating, or overlapping cursor");
   serialized.forEach(key=>seen.add(key));
   rows.push(...page.slice(0,rowsPerPage));
   if(complete)return {rows,complete:true,pages:i+1};
   after=Object.fromEntries(fields.map(([argument],index)=>[argument,keys.at(-1)[index]]));
  }
 }catch(error){
  if(signal?.aborted)throw error;
  return {rows,complete:false,pages:Math.ceil(rows.length/rowsPerPage),reason:"failed_page"};
 }
 return {rows,complete:false,pages:limit,reason:"client_bound"};
}
