import {latn,num,amount,date,stamp,parseDate,shift,today} from "./format.js";
import {readPages} from "./pagination.js";

const byId = id => document.getElementById(id);
const labels = {google:"Google Ads",snapchat:"Snapchat Ads",tiktok:"TikTok Ads"};
const cost = "spend";
const metrics = {spend:"الإنفاق",impressions:"الظهور",clicks:"النقرات",landing:"مشاهدات الهبوط",phone:"الهاتف",whatsapp:"واتساب"};
const contacts = {landing:"platform_landing_page_views",phone:"platform_phone_conversions",whatsapp:"platform_whatsapp_conversions"};
const reviewDetail = () => new URL(location.href).searchParams.get("detail")==="advanced";
const websiteFields = {phone:"phone_button_click",whatsapp:"whatsapp_button_click"};
const wholeContacts = new Intl.NumberFormat("en-US",{maximumFractionDigits:0});
const contactCount = value => value==null ? num(null) : wholeContacts.format(value);
const displayMetric = (key,value) => key in websiteFields ? contactCount(value) : num(value);
const pixelFields = {phone:["PhoneClick","CUSTOM_EVENT_1"],whatsapp:["WhatsAppClick","CUSTOM_EVENT_2"]};
const firstCampaignDay="2026-11-22";
const tabs = [...document.querySelectorAll("[data-tab]")];
const sections = [...document.querySelectorAll("[data-section]")];
const providerOrder=["tiktok","snapchat","google"];
const appliedCampaigns=new Map();
let lastProvider="tiktok";
const overview=()=>active==="all"||active==="website";
const tabFromUrl = () => {
 const tab = new URL(location.href).searchParams.get("tab");
 return ["properties","website",...providerOrder].includes(tab) ? tab : "all";
};
const officialMarks={google:"google-ads.png",snapchat:"snapchat-ghost.svg",tiktok:"tiktok.png"};
for(const tab of tabs){
 const asset=officialMarks[tab.dataset.tab];
 if(!asset)continue;
 const mark=document.createElement("img");
 mark.src="/ads-dashboard/brand-icons/"+asset;
 mark.alt="";
 mark.className="platform-mark";
 tab.prepend(mark);
}
const form = byId("sign-in"), report = byId("report"), status = byId("status");
const config = window.WEB031_CONFIG;
if(config?.staging||config?.url?.includes("ajkxaivtcwsefazfyqfm")) byId("environment").hidden=false;
let client, active = "all", selectedMetric = "clicks", generation = 0, opened = "";
let model, refreshRequest, campaignPage=0;
const campaignPageSize=24;
function node(tag,text,className){
 const el=document.createElement(tag);
 if(text!=null) el.textContent=latn(text);
 if(className) el.className=className;
 return el;
}
function sum(rows,field){
 const measured=rows.map(row=>row[field]).filter(value=>value!=null);
 return measured.length ? measured.reduce((total,x)=>total+x,0) : null;
}
const numeric = x => x===null||x===undefined||x===""||!Number.isFinite(Number(x)) ? null : Number(x);
const validCurrency = (value,currency)=>value==null ? null : currency==="SAR"?value:currency==="USD"?value*3.75:null;
function spend(rows,reconciled){
 const currencies=[...new Set(rows.filter(r=>r.spend!=null).map(r=>r.currency))];
 if(!reconciled) return currencies.length===1 ? amount(sum(rows,cost),currencies[0]) : currencies.length>1 ? currencies.map(c=>amount(sum(rows.filter(r=>r.currency===c),cost),c)).join(" · ") : "غير متاح";
 const converted=rows.map(row=>({spend:validCurrency(row.spend,row.currency)}));
 return amount(sum(converted,cost),"SAR");
}
export function canonical(rows){
 const maps = new Map();
 for(const row of rows){
  if(!["AUTOMATIC","MANUAL_IMPORT"].includes(row.import_mode)) continue;
  const key=JSON.stringify([row.account_id,row.campaign_id,row.day]);
  if(!maps.has(key)) maps.set(key,{day:row.day,campaignId:row.campaign_id,winners:{}});
  const entry=maps.get(key);
  for(const [metric,field] of Object.entries(contacts)){
   const value=numeric(row[field]);
   const previous=entry.winners[metric];
   const priority=row.import_mode==="AUTOMATIC"?2:1;
   const timestamp=String(row.retrieved_at||"");
   if(value!=null&&(!previous||priority>previous.priority||priority===previous.priority&&timestamp>previous.timestamp)){
    entry[metric]=value;
    entry.winners[metric]={priority,timestamp};
   }
  }
 }
 return [...maps.values()];
}
function range(){
 const end=today(), preset=byId("preset").value;
 if(preset==="custom"){
  const start=parseDate(byId("start").value), end=parseDate(byId("end").value);
  if(!start||!end||start>end||end>today()||end<firstCampaignDay) throw Error("أدخل فترة صالحة تبدأ فيها التغطية المتفق عليها من 22/11/2026.");
  if(Date.parse(end)-Date.parse(start)>366*86400000) throw Error("الفترة القصوى 367 يومًا وفق عقد التقارير.");
  return [start<firstCampaignDay?firstCampaignDay:start,end];
 }
 if(preset==="yesterday") return [shift(end,-1),shift(end,-1)];
 if(preset==="all") return [firstCampaignDay,end];
 if(preset==="month"){
  const first=end.slice(0,7)+"-01";
  return [first<firstCampaignDay?firstCampaignDay:first,end];
 }
 const start=shift(end,-(Number(preset)||1)+1);
 return [start<firstCampaignDay?firstCampaignDay:start,end];
}
async function rpc(name,args,signal){
 const timeout=AbortSignal.timeout(15000);
 const {data,error,status:httpStatus}=await client.rpc(name,args).abortSignal(signal?AbortSignal.any([signal,timeout]):timeout);
 if(httpStatus===401&&!signal?.aborted)clearProtectedView("انتهت الجلسة. سجّل الدخول مرة أخرى.");
 if(error) throw Error("تعذرت قراءة "+name+" ("+(error.code||"network")+")");
 return data;
}
function unpack(row,source){
 const p=row.payload||{};
 return {source,day:row.day,campaignId:row.campaign_id,name:p.campaign||p.campaign_name||p.name||row.campaign_id,
 status:p.campaign_status??p.status??null,currency:row.currency,spend:numeric(p.spend),payload:p,mode:row.mode,timezone:row.timezone,
 impressions:numeric(p.impressions),clicks:numeric(p.destination_clicks??p.clicks)};
}
async function readSource(source,start,end,signal){
 const page={source_name:source,start_day:start,end_day:end};
 const campaignCursor=[["after_day","day"],["after_campaign","campaign_id"]];
 const [base,contact,pixel]=await Promise.allSettled([
  readPages(rpc,"safwat_campaign_history_page",page,campaignCursor,{signal}),
  readPages(rpc,"safwat_contact_history_page",page,[...campaignCursor,["after_account","account_id"],["after_mode","import_mode"]],{signal}),
  source==="google"?Promise.resolve([]):rpc("safwat_v2_pixel_receipts",{source_name:source},signal),
 ]);
 const baseRows=base.value?.rows.map(row=>unpack(row,source))??[];
 const canonicalRows=canonical(contact.value?.rows??[]);
 const campaignDays=Map.groupBy(canonicalRows,row=>JSON.stringify([row.campaignId,row.day]));
 for(const row of baseRows){
  if(!contact.value?.complete||row.payload.verification==="SOURCE_EXPORT_UNRECONCILED") continue;
  const known=campaignDays.get(JSON.stringify([row.campaignId,row.day]))||[];
  const fallback={day:row.day,campaignId:row.campaignId};
  for(const [metric,field] of Object.entries(contacts)){
   if(known.every(entry=>entry[metric]==null)&&numeric(row.payload[field])!=null)fallback[metric]=numeric(row.payload[field]);
  }
  if(Object.keys(fallback).length>2)canonicalRows.push(fallback);
 }
 const partial=[];
 const failures=[];
 for(const [read,label] of [[base,"الحملات"],[contact,"التحويلات"]]){
  if(read.value?.complete) continue;
  (read.value?.rows.length?partial:failures).push(label);
 }
 if(pixel.status!=="fulfilled")failures.push("Pixel");
 return {source,rows:baseRows,contact:canonicalRows,pixel:pixel.value??[],partial,failures};
}
const glyphs={
 spend:'M4 5v6c0 2 4 3 8 3m-8-7c0 2 4 3 8 3s8-1 8-3V5M4 5c0-2 4-3 8-3s8 1 8 3-4 3-8 3-8-1-8-3Zm0 6v6c0 2 4 3 8 3m2-5c0-1 2-2 4-2s4 1 4 2-2 2-4 2-4-1-4-2Zm0 0v5c0 1 2 2 4 2s4-1 4-2v-5',
 impressions:'M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 clicks:'M5 3l14 9-6 .8-3 6L5 3Zm8 10 4 6',
 landing:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c3 3 4 6 4 10s-1 7-4 10c-3-3-4-6-4-10s1-7 4-10Z',
 phone:'M5 3h3l2 5-2 2c1 3 3 5 6 6l2-2 5 2v3c0 1-1 2-2 2C10 21 3 14 3 5c0-1 1-2 2-2Z',
 whatsapp:'M20 11a8 8 0 0 1-12 7l-4 1 1-4a8 8 0 1 1 15-4ZM8 8l2 3-1 1c1 1 2 2 3 2l1-1 3 1',
};
function svgNode(name,attrs){
 const element=document.createElementNS("http://www.w3.org/2000/svg",name);
 for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
 return element;
}
function icon(key){
 const svg=svgNode("svg",{viewBox:"0 0 24 24","aria-hidden":"true",class:"kpi-icon",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round"});
 svg.append(svgNode("path",{d:glyphs[key]}));return svg;
}
function card(title,value,key){
 const el=node("article");
 if(key){el.dataset.metric=key;el.append(icon(key));}
 el.append(node("span",title),node("b",value));return el;
}
function section(title){
 const el=node("section",null,"panel");el.append(node("h2",title));return el;
}
function measuredCoverage(entries,key){
 const keys=(entry,rows)=>new Set(rows.map(row=>JSON.stringify([entry.source,row.campaignId,row.day])));
 const eligible=new Set(), known=new Set();
 for(const entry of entries){
  const rows=key in contacts ? entry.contact : entry.rows;
  for(const item of keys(entry,[...entry.rows,...(key in contacts?entry.contact:[])])) eligible.add(item);
  for(const item of keys(entry,rows.filter(row=>row[key]!=null))) known.add(item);
 }
 return eligible.size&&known.size<eligible.size ? "تغطية "+num(known.size)+"/"+num(eligible.size)+" سجل" : "";
}
function dayName(start,end){
 return start===end ? date(start):date(start)+" – "+date(end);
}
function receiptWindows(rows,key,start,end){
 return rows.filter(row=>pixelFields[key].includes(row.event_name))
  .filter(row=>!row.period_from||!row.period_through||row.period_from<=end&&row.period_through>=start);
}
// Pick the greatest verified date coverage for each compatible series.
// For equal coverage prefer fewer windows, retaining the aggregate over its constituent days.
export function nonoverlappingReceipts(rows,start,end){
 const eligible=rows.filter(row=>row.period_from&&row.period_through&&row.period_from>=start&&row.period_through<=end&&row.period_from<=row.period_through&&numeric(row.received_count)!=null);
 const groups=Map.groupBy(eligible,row=>JSON.stringify([row.pixel_id,row.report_timezone,row.domain_scope??null]));
 return [...groups.values()].map(group=>{
  const rowsByEnd=group.sort((a,b)=>a.period_through.localeCompare(b.period_through)||String(b.captured_at).localeCompare(String(a.captured_at)));
  const best=[{days:0,rows:[]}];
  for(const [i,row] of rowsByEnd.entries()){
   const earlier=rowsByEnd.findLastIndex((entry,index)=>index<i&&entry.period_through<row.period_from);
   const previous=best[earlier+1];
   const days=1+(Date.parse(row.period_through)-Date.parse(row.period_from))/86400000;
   const withRow={days:previous.days+days,rows:[...previous.rows,row]};
   const withoutRow=best[i];
   best.push(withRow.days>withoutRow.days||(withRow.days===withoutRow.days&&withRow.rows.length<withoutRow.rows.length)?withRow:withoutRow);
  }
  const selected=best.at(-1);
  return {...selected,value:selected.rows.reduce((total,row)=>total+Number(row.received_count),0)};
 });
}
function scopes(entries,key,websiteRows,{start,end,scope}){
 const el=node("article");
 el.append(node("span",metrics[key]));
 const add=(label,value)=>{const line=node("div",null,"contact-source");line.append(node("b",contactCount(value)),node("small",label,"note"));el.append(line);};
 const partial=measuredCoverage(entries,key);
 if(partial)el.append(node("small",partial,"note"));
 for(const item of entries){
  const series=nonoverlappingReceipts(receiptWindows(item.pixel,key,start,end),start,end);
  const title=labels[item.source];
  for(const item of series){
   add(title+" · أحداث Pixel المستلمة · "+num(item.days)+" يومًا",item.value);
   el.append(node("small",item.rows.map(r=>dayName(r.period_from,r.period_through)).join("، "),"note pixel-summary"));
  }
  const attributed=sum(item.contact,key);
  if(attributed!=null||!series.length) add(title+" · تحويلات منسوبة",attributed);
 }
 if(!scope)add(websiteRows===undefined?"قياس الموقع · تعذّرت القراءة":"نقرات قياس الموقع",websiteValue(websiteRows,websiteFields[key]));
 const more=node("details");more.append(node("summary","تفاصيل المصادر"));
 for(const item of entries){
  more.append(node("p",labels[item.source]+" · منسوب: "+contactCount(sum(item.contact,key))));
  for(const pixel of receiptWindows(item.pixel,key,start,end)){
   const dated=pixel.period_from&&pixel.period_through;
   const period=dated?dayName(pixel.period_from,pixel.period_through):"لقطة بلا نطاق زمني";
   const outside=dated&&(pixel.period_from<start||pixel.period_through>end);
   more.append(node("p","Pixel · "+contactCount(pixel.received_count)+" · "+period+(outside?" · فترة أصلية تتجاوز الفلتر":"")+" · "+stamp(pixel.captured_at)));
  }
 }
 el.append(more);
 return el;
}
function websiteValue(rows,event){
 const raw=rows?.counts??rows?.event_counts??rows?.events_by_type??rows?.by_event??rows?.totals;
 if(Array.isArray(raw)) return sum(raw.filter(row=>[row.event_type,row.event_name,row.event].includes(event)).map(row=>({n:numeric(row.count??row.total)})),"n");
 return numeric(raw?.[event]);
}
function dailyRows(rows,contact,start,end){
 const base=Map.groupBy(rows,row=>row.day), conversions=Map.groupBy(contact,row=>row.day);
 const result=[];
 for(let day=start;day<=end;day=shift(day,1)){
  const stats=base.get(day)||[], leads=conversions.get(day)||[];
  result.push({day,stats,spend:sum(stats.map(row=>({spend:overview()?validCurrency(row.spend,row.currency):row.spend})),"spend"),
   impressions:sum(stats,"impressions"), clicks:sum(stats,"clicks"),landing:sum(leads,"landing"),phone:sum(leads,"phone"),whatsapp:sum(leads,"whatsapp")});
 }
 return result;
}
function chart(buckets,rows){
 const container=section("تحليل الأداء اليومي"), label=node("label","المقياس"), choice=node("select");
 for(const [key,title] of Object.entries(metrics)){const option=node("option",title);option.value=key;choice.append(option);}
 choice.value=selectedMetric;choice.onchange=()=>{selectedMetric=choice.value;render();report.querySelector(".trend-metric")?.focus();};
 choice.className="trend-metric";label.append(choice);container.append(label);
 const alternate=selectedMetric==="clicks"?"impressions":selectedMetric==="impressions"?"clicks":null;
 const currencies=[...new Set(rows.filter(row=>row.spend!=null).map(row=>row.currency))];
 const available=buckets.filter(b=>b[selectedMetric]!=null||(alternate&&b[alternate]!=null));
 if(!available.length){container.append(node("p","لا توجد بيانات للمقياس في الفترة المحددة.","note"));return container;}
 const graph=node("div",null,"trend-chart");
 const width=Math.max(460,buckets.length*34), height=180, left=55, bottom=height-29, right=width-18;
 const svg=svgNode("svg",{viewBox:"0 0 "+width+" "+height,role:"img","aria-label":metrics[selectedMetric]+(alternate?" و"+metrics[alternate]:"")});
 const cols=[selectedMetric,...(alternate?[alternate]:[])];
 const value=(bucket,key)=>key===cost&&currencies.length>1&&!overview()?sum(bucket.stats.map(row=>({spend:validCurrency(row.spend,row.currency)})),"spend"):bucket[key];
 const values=buckets.flatMap(b=>cols.map(key=>value(b,key))).filter(n=>n!=null);
 const top=Math.max(1,...values);
 const low=Math.min(0,...values), extent=top-low;
 const y=v=>bottom-((v-low)/extent)*(bottom-15);
 for(let step=0;step<=4;step++){
  const tick=low+extent*step/4, py=y(tick);
  svg.append(svgNode("line",{x1:left,x2:right,y1:py,y2:py,stroke:"#416174","stroke-width":".6"}));
  const label=svgNode("text",{x:left-7,y:py+4,"text-anchor":"end",fill:"#A8BCCB","font-size":"11"});
  label.textContent=new Intl.NumberFormat("en-US",{maximumFractionDigits:1,notation:"compact"}).format(tick);svg.append(label);
 }
 const x=i=>left+(buckets.length===1?(right-left)/2:i*(right-left)/(buckets.length-1));
 for(const [needle,key] of cols.entries()){
  const color=needle?"#39C6F4":"#E5C078";
  let path="",draw=false;
  for(const [i,bucket] of buckets.entries()){
   const raw=value(bucket,key);
   if(raw==null){draw=false;continue;}
   const px=x(i),py=y(raw);
   path+=(draw?"L":"M")+px+" "+py+" ";draw=true;
   const dot=svgNode("circle",{cx:px,cy:py,r:3,fill:color});
   const title=svgNode("title",{});
   title.textContent=date(bucket.day)+" · "+(key===cost?amount(raw,overview()||currencies.length>1?"SAR":currencies[0]):displayMetric(key,raw));dot.append(title);svg.append(dot);
  }
  svg.insertBefore(svgNode("path",{d:path,fill:"none",stroke:color,"stroke-width":2}),svg.firstChild);
 }
 for(const [i,b] of buckets.entries()){
  if(i%Math.max(1,Math.ceil(buckets.length/9))&&i!==buckets.length-1)continue;
  const label=svgNode("text",{x:x(i),y:height-8,"text-anchor":"middle",fill:"#A8BCCB","font-size":"11"});
  label.textContent=date(b.day).slice(0,5);svg.append(label);
 }
 graph.tabIndex=0;graph.append(svg);
 container.append(graph,node("p",cols.map(key=>metrics[key]).join(" · ")+" | الخط ينقطع عند غياب القراءة","note"));
 return container;
}
function tablePanel(title,headers,records){
 const panel=section(title);
 if(!records.length){panel.append(node("p","لا توجد بيانات للفترة المحددة.","note"));return panel;}
 const wrap=node("div",null,"table"), table=node("table",null,"report-table"), head=node("thead"), row=node("tr"), body=node("tbody");
 wrap.tabIndex=0;wrap.setAttribute("aria-label",title);
 for(const name of headers){const heading=node("th",name);heading.scope="col";row.append(heading);}
 head.append(row);
 for(const record of records){const line=node("tr");for(const value of record)line.append(node("td",value));body.append(line);}
 table.append(head,body);wrap.append(table);panel.append(wrap);return panel;
}
function dailyReport(buckets){
 return tablePanel("التقارير اليومية بالتفصيل",["التاريخ",...Object.values(metrics)],buckets
  .filter(b=>Object.keys(metrics).some(key=>b[key]!=null))
  .reverse().map(b=>[date(b.day),spend(b.stats,overview()),...Object.keys(metrics).slice(1).map(key=>displayMetric(key,b[key]))]));
}
function contactDistribution(contacts){
 const panel=section("توزيع التواصل");
 const phone=sum(contacts,"phone"), whatsapp=sum(contacts,"whatsapp");
 if(phone==null||whatsapp==null){
  panel.append(node("p","لا تتوفر القيمتان المنسوبتان للحملات لرسم التوزيع.","note"));return panel;
 }
 const total=phone+whatsapp;
 const composition=node("div",null,"contact-composition");
 const donut=node("div",null,"contact-donut");
 donut.style.setProperty("--phone-share",(total>0?Math.round(phone/total*100):0)+"%");
 donut.dataset.empty=String(total===0);
 const donutText=node("div");
 donutText.append(node("b",contactCount(total)),node("small","إجمالي التحويلات المنسوبة"));
 donut.append(donutText);
 const totals=node("dl",null,"contact-legend");
 for(const [key,value] of [["phone",phone],["whatsapp",whatsapp]]){
  const item=node("div");item.dataset.metric=key;
  const label=node("dt",metrics[key]);label.prepend(icon(key));
  item.append(label,node("dd",contactCount(value)+(total>0?" · "+Math.round(value/total*100)+"%":"")));totals.append(item);
 }
 composition.append(donut,totals);panel.append(composition,node("p","التوزيع حسب التحويلات المنسوبة للحملات؛ لا يشمل نقرات قياس الموقع أو أحداث Pixel.","note"));return panel;
}
function platformComparison(entries){
 const panel=section("مقارنة أداء المنصات"), chart=node("div",null,"platform-comparison");
 const values=entries.map(entry=>[entry.source,sum(entry.rows,"impressions")]), max=Math.max(1,...values.map(([,value])=>value??0));
 for(const [source,value] of values){
  const item=node("article");item.dataset.platform=source;
  const bar=node("div",null,"platform-bar");bar.style.setProperty("--ratio",String((value??0)/max));
  const mark=node("img");mark.alt="";mark.src="/ads-dashboard/brand-icons/"+officialMarks[source];
  item.append(node("b",num(value)),bar,mark,node("span",labels[source]));chart.append(item);
 }
 panel.append(chart,node("p","المقارنة حسب مرات الظهور.","note"));return panel;
}
function platformDetails(entries,runs,website){
 return tablePanel("تفاصيل القياس حسب المنصة",["المنصة","الهبوط","الهاتف","واتساب","آخر مزامنة","حالة المزامنة"],entries.map(entry=>{
  const latest=runs.find(r=>r.source===entry.source&&r.state==="OK");
  const site=website[entry.source];
  return [labels[entry.source],num(websiteValue(site,"landing_page_view")),contactCount(websiteValue(site,"phone_button_click")),contactCount(websiteValue(site,"whatsapp_button_click")),stamp(latest?.synced_at),latest?"آخر مزامنة ناجحة":"غير متاح"];
 }));
}
function websiteSummary(site){
 const panel=section("قياس الموقع"), grid=node("div",null,"cards kpi-grid website-summary");
 for(const [event,title,key] of [["website_page_view","مشاهدات الصفحات","impressions"],["landing_page_view","مشاهدات الهبوط","landing"],["phone_button_click","نقرات الهاتف","phone"],["whatsapp_button_click","نقرات واتساب","whatsapp"]])
  grid.append(card(title,displayMetric(key,websiteValue(site,event)),key));
 const details=node("a","تفاصيل قياس الموقع","report-detail-link");
 details.href="?tab=website&detail=advanced";details.addEventListener("click",openReportLink);
 panel.append(grid,details);
 if(site===undefined)panel.append(node("p","تعذرت قراءة قياس الموقع. استخدم زر تحديث لإعادة المحاولة.","note"));
 const properties=Array.isArray(site?.properties)?site.properties:[];
 if(properties.length) {
  const data=properties.map(row=>[row.label??row.property??row.property_id,num(numeric(row.n??row.count))]).filter(([label])=>label);
  panel.append(tablePanel("نشاط صفحات العقارات",["العقار","المشاهدات"],data));
 }
 return panel;
}
function campaignScope(){return overview()?"overview":active;}
function campaignKey(source,id){return JSON.stringify([source,id]);}
function setCampaignOptions(){
 const picker=byId("campaign");
 if(!picker||!model)return;
 const entries=overview()?model.sources:model.sources.filter(item=>item.source===active);
 const choices=new Map();
 for(const entry of entries){
  for(const row of entry.rows)choices.set(campaignKey(entry.source,row.campaignId),row.name);
  for(const row of entry.contact){
   const key=campaignKey(entry.source,row.campaignId);
   if(!choices.has(key))choices.set(key,row.campaignId);
  }
 }
 const selected=appliedCampaigns.get(campaignScope())||"";
 if(selected&&!choices.has(selected))choices.set(selected,JSON.parse(selected)[1]);
 picker.replaceChildren(new Option("جميع الحملات",""),...[...choices].sort((a,b)=>a[1].localeCompare(b[1],"ar")).map(([key,name])=>{
  const [source,id]=JSON.parse(key);
  return new Option((overview()?labels[source]+" · ":"")+latn(name)+(id===name?"":" · "+id),key);
 }));
 picker.value=selected;
}
function campaigns(entries){
 const box=section("تحليل الحملات الإعلانية"), wrap=node("div",null,"table"), table=node("table"), header=node("tr");
 wrap.setAttribute("aria-label","جدول الحملات، قابل للتمرير أفقيًا");wrap.tabIndex=0;
 let campaignDetail;
 for(const title of ["الحملة والمنصة","الحالة","الإنفاق","الظهور","النقرات","مشاهدات الهبوط","الهاتف","واتساب"]) header.append(node("th",title));
 const head=node("thead");head.append(header);table.append(head);
 table.className="report-table";
 const body=node("tbody");
 const records=[];
 for(const entry of entries){
  const groups=Map.groupBy(entry.rows,row=>row.campaignId), contactGroups=Map.groupBy(entry.contact,row=>row.campaignId);
  const keys=[...new Set([...groups.keys(),...contactGroups.keys()])].sort();
  for(const key of keys)records.push({entry,key,group:groups.get(key)||[],conversions:contactGroups.get(key)||[]});
 }
 const pages=Math.max(1,Math.ceil(records.length/campaignPageSize));
 campaignPage=Math.min(campaignPage,pages-1);
 for(const {entry,key,group,conversions} of records.slice(campaignPage*campaignPageSize,(campaignPage+1)*campaignPageSize)){
   const latest=group.at(-1), name=[...group].reverse().find(row=>row.name!==key)?.name||key;
   const row=node("tr"), campaign=node("td"), button=node("button",name);
   const id=JSON.stringify([entry.source,key]);
   button.setAttribute("aria-expanded",String(opened===id));
   button.onclick=()=>{opened=opened===id?"":id;render();[...report.querySelectorAll("button[data-key]")].find(b=>b.dataset.key===id)?.focus();};
   button.dataset.key=id;campaign.append(button,node("div",labels[entry.source],"note"));row.append(campaign);
   for(const value of [latest?.status||"غير متاح",spend(group,false),num(sum(group,"impressions")),num(sum(group,"clicks")),...Object.keys(contacts).map(field=>displayMetric(field,sum(conversions,field)))]) row.append(node("td",value));
   body.append(row);
   if(opened===id){
    const detail=node("div",null,"campaign-detail");
    detail.append(node("b","تفاصيل الحملة"),node("p","المعرّف "+key+" · "+dayName(group[0]?.day??conversions[0]?.day,latest?.day??conversions.at(-1)?.day)));
    const listing=node("div",null,"campaign-days");
    const byDate=Map.groupBy(conversions,row=>row.day);
    const campaignDays=new Map(group.map(row=>[row.day,row]));
    for(const day of [...new Set([...campaignDays.keys(),...byDate.keys()])].sort()){
     const item=campaignDays.get(day), metrics=byDate.get(day)||[];
     const dayCard=node("div",null,"campaign-day");
     dayCard.append(node("b",date(day)));
     if(item)dayCard.append(node("small",[item.mode==="AUTOMATIC"?"مزامنة تلقائية":"استيراد يدوي",item.timezone,item.payload.verification==="SOURCE_EXPORT_UNRECONCILED"?"المصدر بانتظار المطابقة":null].filter(Boolean).join(" · "),"note"));
     const list=node("dl");
     for(const [label,value] of [["الإنفاق",amount(item?.spend,item?.currency)],["الظهور",num(item?.impressions)],["النقرات",num(item?.clicks)],["الهبوط",num(sum(metrics,"landing"))],["الهاتف",contactCount(sum(metrics,"phone"))],["واتساب",contactCount(sum(metrics,"whatsapp"))]]){
      const pair=node("div");pair.append(node("dt",label),node("dd",value));list.append(pair);
     }
     dayCard.append(list);listing.append(dayCard);
    }
    detail.append(listing);campaignDetail=detail;
   }
 }
 if(!body.children.length)box.append(node("p","لا توجد حملات في الفترة المحددة."));
 else {table.append(body);wrap.append(table);box.append(wrap);}
 if(pages>1){
  const pagination=node("div",null,"campaign-pagination");
  for(const [label,delta] of [["السابق",-1],["التالي",1]]){
   const button=node("button",label);button.disabled=campaignPage+delta<0||campaignPage+delta>=pages;
   button.onclick=()=>{campaignPage+=delta;opened="";render();report.querySelector(".campaign-pagination button:not([disabled])")?.focus();};
   pagination.append(button);
  }
  pagination.append(node("span",num(campaignPage+1)+" / "+num(pages),"note"));box.append(pagination);
 }
 if(campaignDetail)box.append(campaignDetail);
 return box;
}
function advancedPanel(title){
 const panel=section(title);
 const back=node("a","العودة إلى الملخص","report-detail-link");
 back.href="?tab="+encodeURIComponent(active);
 back.addEventListener("click",openReportLink);
 const frame=node("iframe",null,"report-detail-frame");
 frame.title=title;
 frame.src="?tab="+encodeURIComponent(active)+"&view=legacy&embed=1";
 panel.append(back,frame);
 return panel;
}
window.addEventListener("message",event=>{
 const frame=report.querySelector(".report-detail-frame");
 if(event.origin!==location.origin||event.source!==frame?.contentWindow)return;
 const height=event.data?.safwatMeasurementHeight;
 if(Number.isSafeInteger(height)&&height>=200&&height<=25000)frame.style.height=height+"px";
});
function render(){
 const {start,end,runs,website,sources,syncFailed}=model;
 if(active==="properties"){
  const panel=section("إدارة العقارات");
  const frame=node("iframe",null,"report-detail-frame");
  frame.title="إدارة العقارات";
  frame.src="/ads-dashboard/properties/?embed=1";
  panel.append(frame);
  report.replaceChildren(panel);
  return;
 }
 if(active!=="all"&&reviewDetail()){
  report.replaceChildren(advancedPanel(active==="website"?"القياس المتقدم":labels[active]+" · التقارير التفصيلية"));
  return;
 }
 const scope=appliedCampaigns.get(campaignScope());
 let entries=overview()?sources:sources.filter(x=>x.source===active);
 if(scope)entries=entries.filter(entry=>JSON.parse(scope)[0]===entry.source).map(entry=>{
  const matches=row=>campaignKey(entry.source,row.campaignId)===scope;
  return {...entry,rows:entry.rows.filter(matches),contact:entry.contact.filter(matches),pixel:[]};
 });
 const rows=entries.flatMap(entry=>entry.rows), contactRows=entries.flatMap(entry=>entry.contact);
 const heading=section((overview()?"النظرة العامة وقياس الموقع":labels[active])+" · "+dayName(start,end));
 const grid=node("div",null,"cards kpi-grid");
 for(const [field,value] of [[cost,spend(rows,overview())],["impressions",num(sum(rows,"impressions"))],["clicks",num(sum(rows,"clicks"))],["landing",num(sum(contactRows,"landing"))],["phone",contactCount(sum(contactRows,"phone"))],["whatsapp",contactCount(sum(contactRows,"whatsapp"))]]){
  const item=card(metrics[field],value,field), partial=measuredCoverage(entries,field);
  if(partial)item.append(node("small",partial,"note"));
  grid.append(item);
 }
 heading.append(grid);
 if(!overview()){
  const detail=node("a","التقارير التفصيلية","report-detail-link");
  detail.href="?tab="+encodeURIComponent(active)+"&detail=advanced";
  detail.addEventListener("click",openReportLink);heading.append(detail);
 }
 if(overview())heading.append(node("p","الإنفاق الإجمالي تقديري بالريال وفق سعر المراجعة الثابت 1 USD = 3.75 SAR. العملات الأصلية في تفاصيل الحملات.","note"));
 const coverage=node("div",null,"coverage note");
 for(const item of entries){
  const days=new Set(item.rows.map(r=>r.day));
  const run=runs.filter(r=>r.source===item.source&&r.state==="OK").sort((a,b)=>String(b.synced_at).localeCompare(String(a.synced_at)))[0];
  const total=1+(Date.parse(end)-Date.parse(start))/86400000;
  const stale=run?.coverage_through&&run.coverage_through<end?(" · آخر يوم متزامن "+date(run.coverage_through)):"";
  const interrupted=item.partial.length?" · عرض جزئي: "+item.partial.join("، "):"";
  coverage.append(node("span",labels[item.source]+" · "+num(days.size)+"/"+num(total)+" يوم · "+(days.size<total?"تغطية جزئية أو غير متاحة · ":"")+"آخر تحديث "+stamp(run?.synced_at)+stale+interrupted+(item.failures.length?" · تعذرت قراءة "+item.failures.join("، "):"")));
 }
 if(syncFailed)coverage.append(node("span","تعذرت قراءة حالة المزامنة."));
 heading.append(coverage);
 const site=scope?undefined:website[overview()?"all":active];
 if(scope)heading.append(node("p","يقتصر فلتر الحملة على تقارير الإعلانات. تفاصيل قياس الموقع لها فلاتر مستقلة.","note"));
 if(!rows.length&&!contactRows.length) heading.append(node("p","لا توجد بيانات إعلانية مؤكدة للفترة المختارة."));
 const contact=section("الهاتف وواتساب"), contactGrid=node("div",null,"cards contact");
 contactGrid.append(...["phone","whatsapp"].map(key=>scopes(entries,key,site,{start,end,scope})));contact.append(contactGrid);
 const days=dailyRows(rows,contactRows,start,end);
 const analysis=node("div",null,"report-pair");
 analysis.append(contactDistribution(contactRows),overview()?platformComparison(entries):chart(days,rows));
 const tables=node("div",null,"report-pair");
 tables.append(campaigns(entries),dailyReport(days));
 report.replaceChildren(heading,analysis);
 if(overview()){
  if(!scope)report.append(platformDetails(entries,runs,website),websiteSummary(site));
  else {
   const details=node("a","تفاصيل قياس الموقع","report-detail-link");
   details.href="?tab=website&detail=advanced";details.addEventListener("click",openReportLink);
   report.append(details);
  }
 }
 report.append(tables,contact);
}
async function refresh(){
 let start,end;
 try{[start,end]=range();}catch(error){status.textContent=error.message;return;}
 const token=++generation;
 refreshRequest?.abort();
 refreshRequest=new AbortController();
 const signal=refreshRequest.signal;
 model=null; opened=""; campaignPage=0;
 report.replaceChildren(node("p","جارٍ تحميل بيانات الفترة "+dayName(start,end)+"…","panel"));
 status.textContent="جارٍ تحميل التقارير…";report.setAttribute("aria-busy","true");
 const [sources,runs,...website]=await Promise.all([
  Promise.all(Object.keys(labels).map(source=>readSource(source,start,end,signal))),
  rpc("safwat_v2_sync_status",{},signal).catch(()=>undefined),
  ...["all",...Object.keys(labels)].map(source=>rpc("safwat_v2_live",{from_time:new Date(start+"T00:00:00+03:00").toISOString(),through_time:new Date(shift(end,1)+"T00:00:00+03:00").toISOString(),include_test:config?.staging===true,property_filter:null,source_filter:source==="all"?null:source},signal).catch(()=>undefined)),
 ]);
 if(token!==generation||signal.aborted)return;
 const websiteBySource=Object.fromEntries(["all",...Object.keys(labels)].map((key,i)=>[key,website[i]]));
 model={start,end,sources,runs:runs??[],syncFailed:runs===undefined,website:websiteBySource};
 status.textContent=sources.some(s=>s.failures.length||s.partial.length)?"بيانات الفترة المطلوبة غير مكتملة.":"";
 report.removeAttribute("aria-busy");setCampaignOptions();render();
}
async function connect(){
 const {data}=await client.auth.getSession();
 if(!data.session){form.hidden=false;return;}
 const role=await rpc("safwat_v2_access_role");
 if(["DASHBOARD_VIEWER","EXISTING_ADMIN"].includes(role)){
  form.hidden=true;
  status.replaceChildren(node("span","تقارير الإدارة تتطلب حساب المالك. "));
  const link=node("a","فتح لوحة المشاهدة المعتادة");link.href="/ads-dashboard/?tab=tiktok&view=legacy";status.append(link);return;
 }
 if(role!=="OWNER_ADMIN") throw Error("هذه اللوحة مخصصة للإدارة.");
 form.hidden=true;byId("dashboard").hidden=false;
 selectTab(tabFromUrl());await refresh();
}
function clearProtectedView(message){
 ++generation;
 refreshRequest?.abort();
 model=null; opened=""; campaignPage=0;
 report.replaceChildren();report.removeAttribute("aria-busy");
 byId("dashboard").hidden=true;form.hidden=false;
 status.textContent=message;
}
if(config&&window.supabase){
 client=window.supabase.createClient(config.url,config.publishableKey);
 client.auth.onAuthStateChange(event=>{
  if(event==="SIGNED_OUT")clearProtectedView("تم تسجيل الخروج.");
 });
 connect().catch(error=>{status.textContent=latn(error.message);});
 form.onsubmit=async event=>{
  event.preventDefault();status.textContent="جارٍ تسجيل الدخول…";
  const fields=new FormData(form);
  const {error}=await client.auth.signInWithPassword({email:fields.get("email"),password:fields.get("password")});
  form.elements.password.value="";
  if(error){status.textContent="تعذّر تسجيل الدخول.";return;}
  connect().catch(error=>{status.textContent=latn(error.message);});
 };
}else status.textContent="تهيئة الاتصال غير متاحة.";
function openReportLink(event){
 if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();
 history.pushState(null,"",event.currentTarget.href);
 selectTab(tabFromUrl());
}
function selectTab(value){
 active=value;opened="";campaignPage=0;
 if(providerOrder.includes(value))lastProvider=value;
 const tabName=overview()?"website":value;
 for(const tab of tabs){
  if(tab.dataset.tab===tabName)tab.setAttribute("aria-current","page");
  else tab.removeAttribute("aria-current");
 }
 const sectionName=value==="properties"?"properties":overview()?"overview":"reports";
 for(const section of sections){
  if(section.dataset.section===sectionName)section.setAttribute("aria-current","page");
  else section.removeAttribute("aria-current");
 }
 if(byId("admin-platforms"))byId("admin-platforms").hidden=value==="properties";
 if(model){setCampaignOptions();render();}
}
function navigate(value){
 const url=new URL(location.href);
 url.searchParams.delete("detail");
 if(value==="all")url.searchParams.delete("tab");else url.searchParams.set("tab",value);
 if(url.href!==location.href)history.pushState(null,"",url);
 selectTab(value);
}
tabs.forEach(tab=>tab.onclick=()=>navigate(tab.dataset.tab));
sections.forEach(section=>section.onclick=()=>navigate(section.dataset.section==="reports"?lastProvider:section.dataset.section==="overview"?"all":"properties"));
window.addEventListener("popstate",()=>selectTab(tabFromUrl()));
byId("preset").onchange=()=>{byId("custom").hidden=byId("preset").value!=="custom";};
for(const key of ["start","end"])byId(key).oninput=event=>{event.target.value=latn(event.target.value);};
byId("filters").onsubmit=event=>{
 event.preventDefault();
 appliedCampaigns.set(campaignScope(),byId("campaign")?.value||"");
 refresh();
};
byId("refresh").onclick=refresh;
byId("sign-out").onclick=async()=>{if((await client.auth.signOut()).error)status.textContent="تعذّر تسجيل الخروج."};
