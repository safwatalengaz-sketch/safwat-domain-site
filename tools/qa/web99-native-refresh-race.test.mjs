// WEB-99: isolated selection race regression; no network, real credentials, or production access.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const source = readFileSync(new URL("../../ads-dashboard/app.js", import.meta.url), "utf8");
const start = source.indexOf("function nativePixelSnapshots(");
const end = source.indexOf("async function renderCurrentReport(", start);
assert.ok(start >= 0 && end > start);
const snippet = source.slice(start, end);
class Node {
  constructor(tag) { this.tag=tag; this.children=[]; this.options=[]; this.value=""; this.hidden=false; this.textContent=""; }
  setAttribute() {}
  add(o) { this.options.push(o); if (!this.value) this.value=o.value; }
  replaceChildren(...n) { this.children=n; }
  querySelector(tag) { return this.children.find(x=>x.tag===tag)||null; }
}
class Option { constructor(text,value) { this.text=text; this.value=value; } }
for (const tab of ["google","tiktok"]) test(tab+" refresh preserves a selection changed during pending RPC", async()=>{
  const panel=new Node("section"),old=new Node("select"),note=new Node("small");
  const pixel="fixture-pixel", key=day=>[pixel,day,day,"UTC+00:00"].join("|");
  const dates=["2026-12-10","2026-12-11"];
  old.value=tab==="google"?dates[1]:key(dates[1]);
  panel.replaceChildren(old,note);
  let resolve;
  const pending=new Promise(r=>resolve=r);
  const deps={el:()=>panel,document:{createElement:tag=>new Node(tag)},Option,client:{rpc:()=>pending},generation:1,
    activeTab:tab,riyadhDay:{format:()=>"2026-12-12"},reportDays:()=>["2026-12-10","2026-12-12"],
    date:{format:x=>x.toISOString()},number:{format:String},metricIcons:{},measurementCard:(icon,label,value)=>({tag:"metric",label,value})};
  const api=new Function(...Object.keys(deps),snippet+";return {renderGoogleNativeContacts,renderPixelReceipts};")(...Object.values(deps));
  const work=tab==="google"?api.renderGoogleNativeContacts(1,{mode:"7"},true):api.renderPixelReceipts(tab,1,true);
  old.value=tab==="google"?dates[0]:key(dates[0]);
  const rows=tab==="google"?dates.map((d,i)=>({report_day:d,phone:i,whatsapp:i+1,phone_observed_at:d+"T19:00:00Z",whatsapp_observed_at:d+"T19:00:00Z"})):
    dates.map((d,i)=>({pixel_id:pixel,event_name:"WhatsAppClick",period_from:d,period_through:d,report_timezone:"UTC+00:00",received_count:i+1,captured_at:d+"T20:00:00Z"}));
  resolve({data:rows,error:null}); await work;
  assert.equal(panel.querySelector("select").value,old.value);
  const cards=panel.querySelector("div").children;
  assert.deepEqual(cards.map(x=>x.value),tab==="google"?[0,1]:[null,1]);
});
