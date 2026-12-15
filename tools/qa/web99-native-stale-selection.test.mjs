import { readFileSync } from "node:fs";
import { test } from "node:test";

function check(ok, message) { if (!ok) throw Error(message); }
class Node {
 constructor(tag){this.tag=tag;this.children=[];this.options=[];this.value="";this.hidden=false;this.textContent="";}
 setAttribute(){}
 add(o){this.options.push(o);if(!this.value)this.value=o.value;}
 replaceChildren(...n){this.children=n;}
 querySelector(tag){return this.children.find(x=>x.tag===tag)||null;}
}
class Option {constructor(text,value){this.text=text;this.value=value;}}
const days=["2026-12-10","2026-12-11"];
const pixel="fixture-pixel",key=day=>[pixel,day,day,"UTC+00:00"].join("|");
const googleRows=days.map((d,i)=>({report_day:d,phone:i?2:null,whatsapp:i?1:null,phone_observed_at:i?d+"T20:00:00Z":null,whatsapp_observed_at:i?d+"T20:00:00Z":null}));
const tiktokRows=days.flatMap((d,i)=>[{pixel_id:pixel,event_name:"WhatsAppClick",period_from:d,period_through:d,report_timezone:"UTC+00:00",received_count:2,captured_at:d+"T20:00:00Z"},...(i?[{pixel_id:pixel,event_name:"PhoneClick",period_from:d,period_through:d,report_timezone:"UTC+00:00",received_count:2,captured_at:d+"T12:00:00Z"}]:[])]);
async function exerciseApp(source,tab){
 const panel=new Node("section");let bad=false;
 const data=tab==="google"?googleRows:tiktokRows;
 const deps={el:()=>panel,document:{createElement:tag=>new Node(tag)},Option,client:{rpc:async()=>bad?{error:"fixture failure"}:{data,error:null}},generation:1,activeTab:tab,riyadhDay:{format:()=>"2026-12-12"},reportDays:()=>days,date:{format:x=>x.toISOString()},number:{format:String},metricIcons:{},measurementCard:(icon,label,value)=>({tag:"metric",label,value})};
 const start=source.indexOf("function nativeNoteText("); const end=source.indexOf("async function renderCurrentReport(",start);
 check(start>=0&&end>start,"snippet");
 const api=new Function(...Object.keys(deps),source.slice(start,end)+";return {renderGoogleNativeContacts,renderPixelReceipts,markNativeStale};")(...Object.values(deps));
 const render=()=>tab==="google"?api.renderGoogleNativeContacts(1,{mode:"7"},true):api.renderPixelReceipts(tab,1,true);
 await render();
 const pick=panel.querySelector("select"), note=panel.querySelector("small");
 bad=true;
 const r=await render();
 if(tab==="tiktok"&&r===null)api.markNativeStale(note,"تعذّر تحديث البيكسل؛ القيم المعروضة من الرصد السابق.");
 check(note.textContent.includes("الرصد السابق"),tab+" no warning");
 pick.value=tab==="google"?days[0]:key(days[0]);pick.onchange();
 check(note.textContent.includes("الرصد السابق"),tab+" warning disappeared on date change");
 check(panel.querySelector("div").children[0].value===null,tab+" unknown became zero");
 bad=false;await render();
 check(!panel.querySelector("small").textContent.includes("الرصد السابق"),tab+" warning not cleared after success");
 check(panel.querySelector("select").value===pick.value,tab+" date lost");
}
function exerciseSnap(source){
 const d={snap:{pixels:[{key:"11",label:"11",cards:[]},{key:"10",label:"10",cards:[]}],pixelKey:"11"}};
 const note={textContent:"أحدث رصد مستقل"}; let handler;
 const root={querySelector:q=>q===".snap-pixel small"?note:null};
 const parent={};
 const deps={d,root,parent,document:{activeElement:null},addEventListener:(n,f)=>{handler=f},esc:String,snapCards:()=>""};
 const start=source.indexOf("function snapPixelMarkup()");const end=source.indexOf("function render(){",start);
 check(start>=0&&end>start,"snap snippet");
 const api=new Function(...Object.keys(deps),source.slice(start,end)+";return {snapPixelMarkup};")(...Object.values(deps));
 handler({source:parent,data:{snapPixelError:true}});
 d.snap.pixelKey="10";
 check(api.snapPixelMarkup().includes("الرصد السابق"),"snap warning disappeared when picker rerenders");
 handler({source:parent,data:{snapPixels:d.snap.pixels}});
 check(!api.snapPixelMarkup().includes("الرصد السابق"),"snap warning not cleared");
}

const app=readFileSync(new URL("../../ads-dashboard/app.js",import.meta.url),"utf8");
const legacy=readFileSync(new URL("../../ads-dashboard/legacy-view.js",import.meta.url),"utf8");
for(const tab of ["google","tiktok"]) test(tab+" stale status survives date selection and clears on success",()=>exerciseApp(app,tab));
test("Snap iframe stale status survives picker rerender and clears on success",()=>exerciseSnap(legacy));
