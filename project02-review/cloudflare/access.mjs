const decoder=new TextDecoder();
const encode=new TextEncoder();
const keysByIssuer=new Map();
const parse=part=>JSON.parse(decoder.decode(bytes(part)));
function bytes(part){
 if(!/^[\w-]+$/.test(part))throw Error("Invalid base64url");
 return Uint8Array.from(atob(part.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
}

async function keys(issuer,upstream){
 const current=keysByIssuer.get(issuer);
 if(current?.expires>Date.now())return current.keySet;
 const response=await upstream(issuer+"/cdn-cgi/access/certs",{redirect:"error"});
 if(!response.ok)throw Error("Access key lookup failed");
 const {keys:keySet}=await response.json();
 if(!Array.isArray(keySet))throw Error("Invalid Access keys");
 keysByIssuer.set(issuer,{keySet,expires:Date.now()+300000});
 return keySet;
}

// Static Assets run behind an internal router which does not forward ctx.access.
export async function authorized(request,env,upstream=fetch){
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_ISSUER??"")||
    !/^[a-f0-9]{64}$/i.test(env.ACCESS_AUDIENCE??""))return false;
 const assertion=request.headers.get("cf-access-jwt-assertion");
 if(!assertion||assertion.length>12000)return false;
 try{
  const parts=assertion.split(".");
  if(parts.length!==3)return false;
  const [head,claims,sig]=parts;
  const {alg,kid}=parse(head);
  const {iss,aud,exp,nbf,sub}=parse(claims);
  const now=Math.floor(Date.now()/1000);
  if(alg!=="RS256"||typeof kid!=="string"||iss!==env.ACCESS_ISSUER||
     !Array.isArray(aud)||!aud.includes(env.ACCESS_AUDIENCE)||
     !Number.isSafeInteger(exp)||exp<=now||
     (nbf!==undefined&&(!Number.isSafeInteger(nbf)||nbf>now))||!sub)return false;
  const jwk=(await keys(iss,upstream)).find(key=>key.kid===kid&&key.kty==="RSA");
  if(!jwk)return false;
  const algorithm={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
  const key=await crypto.subtle.importKey("jwk",jwk,algorithm,false,["verify"]);
  return crypto.subtle.verify(algorithm,key,bytes(sig),encode.encode(head+"."+claims));
 }catch{return false;}
}
