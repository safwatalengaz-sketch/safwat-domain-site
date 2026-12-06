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
const collapsedReports=new Map();
const dateFilters=new Map();
let lastProvider="tiktok";
const overview=()=>active==="all";
const tabFromUrl = () => {
 const tab = new URL(location.href).searchParams.get("tab");
 return ["properties","website","settings",...providerOrder].includes(tab) ? tab : "all";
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
let model, refreshRequest, campaignPage=0, trendStyle="line";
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
 const earliest=active==="website"?null:firstCampaignDay;
 if(preset==="custom"){
  const start=parseDate(byId("start").value), end=parseDate(byId("end").value);
  if(!start||!end||start>end||end>today()||(earliest&&end<earliest)) throw Error("أدخل فترة صالحة.");
  if(Date.parse(end)-Date.parse(start)>366*86400000) throw Error("الفترة القصوى 367 يومًا وفق عقد التقارير.");
  return [earliest&&start<earliest?earliest:start,end];
 }
 if(preset==="yesterday") return [shift(end,-1),shift(end,-1)];
 if(preset==="all") return [earliest??shift(end,-89),end];
 if(preset==="month"){
  const first=end.slice(0,7)+"-01";
  return [earliest&&first<earliest?earliest:first,end];
 }
 const start=shift(end,-(Number(preset)||1)+1);
 return [earliest&&start<earliest?earliest:start,end];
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
  source==="google"||!staffCan("measurement.read")?Promise.resolve([]):rpc("safwat_v2_pixel_receipts",{source_name:source},signal),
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
};
function svgNode(name,attrs){
 const element=document.createElementNS("http://www.w3.org/2000/svg",name);
 for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
 return element;
}
function icon(key){
 if(key==="whatsapp"){
  const mark=node("img",null,"kpi-icon");
  mark.src="/brand/whatsapp.svg";mark.alt="";
  return mark;
 }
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
function collapsibleReport(panel,key,{pinned=[]}={}){
 const heading=panel.firstElementChild, button=node("button",null,"report-toggle");
 button.type="button";
 const arrow=svgNode("svg",{viewBox:"0 0 24 24","aria-hidden":"true",fill:"none",stroke:"currentColor","stroke-width":"2.5"});
 arrow.append(svgNode("path",{d:"m6 9 6 6 6-6","stroke-linecap":"round","stroke-linejoin":"round"}));
 const title=node("span");title.append(...heading.childNodes);arrow.classList.add("report-chevron");button.append(title,arrow);heading.replaceChildren(button);
 const frame=node("div",null,"report-collapse"), content=node("div",null,"report-collapse-content");
 content.append(...[...panel.children].slice(1).filter(element=>!pinned.includes(element)));frame.append(content);panel.append(frame);
 panel.classList.add("responsive-report");
 const id="report-content-"+active+"-"+key;frame.id=id;button.setAttribute("aria-controls",id);
 content.tabIndex=0;content.setAttribute("role","region");content.setAttribute("aria-label",button.textContent);
 for(const table of content.querySelectorAll("table")){
  const columns=[...table.querySelectorAll("thead th")].map(cell=>cell.textContent);
  for(const row of table.querySelectorAll("tbody tr"))[...row.cells].forEach((cell,index)=>{cell.dataset.column=columns[index]??"";});
 }
 const stateKey=active+":"+key;
 function set(open){button.setAttribute("aria-expanded",String(open));frame.dataset.open=String(open);content.inert=!open;}
 set(!collapsedReports.get(stateKey));
 button.onclick=()=>{const close=button.getAttribute("aria-expanded")==="true";collapsedReports.set(stateKey,close);set(!close);};
 return panel;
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
function contactIndicators(entries, rows, {start,end,scope}){
 const attributed={phone:sum(rows,"phone"),whatsapp:sum(rows,"whatsapp")};

 if(entries.length===1&&!scope){
  const [item]=entries;
  const [phone,whatsapp]=["phone","whatsapp"].map(key=>nonoverlappingReceipts(receiptWindows(item.pixel,key,start,end),start,end));
  const periods=series=>series.rows.map(row=>[row.pixel_id,row.report_timezone,row.domain_scope??null,row.period_from,row.period_through]).sort();
  if(phone.length===1&&whatsapp.length===1&&JSON.stringify(periods(phone[0]))===JSON.stringify(periods(whatsapp[0]))){
   const total=1+(Date.parse(end)-Date.parse(start))/86400000;
   const coverage=phone[0].days<total?" · "+num(phone[0].days)+" من "+num(total)+" يومًا":"";
   return {phone:phone[0].value,whatsapp:whatsapp[0].value,label:"أحداث Pixel المستلمة"+coverage};
  }
 }
 return {...attributed,label:"التحويلات المنسوبة للحملات",attributed:true};
}
function overviewMetrics(entries){
 return entries.map(entry=>({
  source:entry.source,
  ...Object.fromEntries(Object.keys(contacts).map(field=>[field,sum(entry.contact,field)])),
 }));
}
function overviewMetricSources(values,field){
 const list=node("dl",null,"overview-kpi-sources");
 for(const item of values){
  const line=node("div");
  line.append(node("dt",labels[item.source]),node("dd",displayMetric(field,item[field])));
  list.append(line);
 }
 return list;
}
function overviewContactEvidence(entries,site,start,end){
 const rows=[];
 for(const item of entries){
  const pixels=["phone","whatsapp"].map(key=>nonoverlappingReceipts(receiptWindows(item.pixel,key,start,end),start,end));
  const values=pixels.map(series=>series.length===1?contactCount(series[0].value):"غير متاح");
  if(pixels.some(series=>series.length))rows.push([labels[item.source],"أحداث Pixel ضمن الفترة",...values]);
  const partial=item.pixel.filter(row=>row.period_from&&row.period_through&&row.period_from<=end&&row.period_through>=start&&(row.period_from<start||row.period_through>end));
  for(const row of partial){
   const field=Object.keys(pixelFields).find(key=>pixelFields[key].includes(row.event_name));
   if(!field||numeric(row.received_count)===null)continue;
   rows.push([labels[item.source],"Pixel · "+dayName(row.period_from,row.period_through),field==="phone"?contactCount(numeric(row.received_count)):"—",field==="whatsapp"?contactCount(numeric(row.received_count)):"—"]);
  }
  const undated=item.pixel.filter(row=>!row.period_from||!row.period_through);
  for(const row of undated){
   const field=Object.keys(pixelFields).find(key=>pixelFields[key].includes(row.event_name));
   if(!field||numeric(row.received_count)===null)continue;
   rows.push([labels[item.source],"Pixel تاريخ غير محدد",field==="phone"?contactCount(numeric(row.received_count)):"—",field==="whatsapp"?contactCount(numeric(row.received_count)):"—"]);
  }
  const attributed=["phone","whatsapp"].map(key=>contactCount(sum(item.contact,key)));
  rows.push([labels[item.source],"تحويلات منسوبة",...attributed]);
 }
 rows.unshift(["الموقع","نقرات مباشرة",contactCount(websiteValue(site,websiteFields.phone)),contactCount(websiteValue(site,websiteFields.whatsapp))]);
 const panel=tablePanel("مصادر أرقام التواصل",["المصدر","نوع القياس","الهاتف","واتساب"],rows);
 panel.append(node("p","تظهر القيم حسب مصدرها. الإجمالي عبر المصادر غير متاح بسبب تداخل الأحداث.","note"));
 return panel;
}
function websiteValue(rows,event){
 const raw=rows?.counts??rows?.event_counts??rows?.events_by_type??rows?.by_event??rows?.totals;
 if(!raw||typeof raw!=="object")return null;
 if(Array.isArray(raw)){
  const matched=raw.filter(row=>[row.event_type,row.event_name,row.event].includes(event));
  return matched.length?sum(matched.map(row=>({n:numeric(row.count??row.total)})),"n"):0;
 }
 return Object.hasOwn(raw,event)?numeric(raw[event]):0;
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
 const styleLabel=node("label","طريقة الرسم"), style=node("select",null,"trend-style");
 style.append(new Option("خط","line"),new Option("شموع","candles"));
 style.value=trendStyle;style.onchange=()=>{trendStyle=style.value;render();report.querySelector(".trend-style")?.focus();};
 styleLabel.append(style);container.append(styleLabel);
 const alternate=trendStyle==="line"?(selectedMetric==="clicks"?"impressions":selectedMetric==="impressions"?"clicks":null):null;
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
 if(trendStyle==="candles"){
  const span=Math.max(2,Math.ceil(buckets.length/24));
  for(let start=0;start<buckets.length;start+=span){
   const group=buckets.slice(start,start+span);
   const measured=group.map(bucket=>value(bucket,selectedMetric)).filter(n=>n!=null);
   if(!measured.length)continue;
   const first=measured[0], last=measured.at(-1);
   const px=x(start+(group.length-1)/2), color=last>=first?"#25D366":"#FF7182";
   const stick=svgNode("g",{}), title=svgNode("title",{});
   title.textContent=dayName(group[0].day,group.at(-1).day)+" · "+num(first)+" → "+num(last);
   stick.append(title,svgNode("line",{x1:px,x2:px,y1:y(Math.max(...measured)),y2:y(Math.min(...measured)),stroke:color,"stroke-width":2}),svgNode("rect",{x:px-4,y:Math.min(y(first),y(last)),width:8,height:Math.max(2,Math.abs(y(first)-y(last))),fill:color,rx:1}));
   svg.append(stick);
  }
 }else for(const [needle,key] of cols.entries()){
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
 container.append(graph,node("p",trendStyle==="candles"?metrics[selectedMetric]+" · الأخضر ارتفاع، والأحمر انخفاض خلال الفترة المجمّعة":cols.map(key=>metrics[key]).join(" · ")+" | الخط ينقطع عند غياب القراءة","note"));
 return container;
}
function tablePanel(title,headers,records){
 const panel=section(title);
 if(!records.length){panel.append(node("p","لا توجد بيانات للفترة المحددة.","note"));return panel;}
 const wrap=node("div",null,"table"), table=node("table",null,"report-table"), head=node("thead"), row=node("tr"), body=node("tbody");
 wrap.tabIndex=0;wrap.setAttribute("aria-label",title);
 for(const name of headers){const heading=node("th",name);heading.scope="col";row.append(heading);}
 head.append(row);
 for(const record of records){
  const line=node("tr");
  record.forEach((value,index)=>{const cell=node("td",value);if(/التاريخ|آخر مزامنة|وقت الالتقاط/.test(headers[index]))cell.classList.add("report-date");line.append(cell);});
  body.append(line);
 }
 table.append(head,body);wrap.append(table);panel.append(wrap);return panel;
}
function dailyReport(buckets){
 return collapsibleReport(tablePanel("التقارير اليومية بالتفصيل",["التاريخ",...Object.values(metrics)],buckets
  .filter(b=>Object.keys(metrics).some(key=>b[key]!=null))
  .reverse().map(b=>[date(b.day),spend(b.stats,overview()),...Object.keys(metrics).slice(1).map(key=>displayMetric(key,b[key]))])),"daily");
}
function contactDistribution(contacts){
 const panel=section("توزيع التواصل");
 if(contacts.platformTotals){
  const rows=contacts.platformTotals.map(row=>[labels[row.source],contactCount(row.phone),contactCount(row.whatsapp)]);
  const distribution=tablePanel("توزيع التواصل",["المنصة","الهاتف","واتساب"],rows);
  distribution.append(node("p","تحويلات منسوبة حسب المنصة. لا يتوفر إجمالي فريد عبر المنصات.","note"));
  return distribution;
 }
 const {phone:rawPhone,whatsapp:rawWhatsapp,label}=contacts;
 if(rawPhone==null||rawWhatsapp==null){
  panel.append(node("p","لا تتوفر القيمتان لنفس المصدر والفترة.","note"));return panel;
 }
 const phone=Math.round(rawPhone), whatsapp=Math.round(rawWhatsapp);
 const total=phone+whatsapp;
 const composition=node("div",null,"contact-composition");
 const donut=node("div",null,"contact-donut");
 donut.style.setProperty("--phone-share",(total>0?Math.round(phone/total*100):0)+"%");
 donut.dataset.empty=String(total===0);
 const donutText=node("div");
 donutText.append(node("b",contactCount(total)),node("small","إجمالي التواصل"));
 donut.append(donutText);
 const totals=node("dl",null,"contact-legend");
 for(const [key,value] of [["phone",phone],["whatsapp",whatsapp]]){
  const item=node("div");item.dataset.metric=key;
  const label=node("dt",metrics[key]);label.prepend(icon(key));
  item.append(label,node("dd",contactCount(value)+(total>0?" · "+Math.round(value/total*100)+"%":"")));totals.append(item);
 }
 composition.append(donut,totals);panel.append(composition,node("p",label,"note"));return panel;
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
function websiteSummary(site, includeDetails=true){
 const panel=section("قياس الموقع"), grid=node("div",null,"cards kpi-grid website-summary");
 panel.classList.add("website-measurement-summary");
 for(const [event,title,key] of [["website_page_view","مشاهدات الصفحات","impressions"],["landing_page_view","مشاهدات الهبوط","landing"],["phone_button_click","نقرات الهاتف","phone"],["whatsapp_button_click","نقرات واتساب","whatsapp"]])
  grid.append(card(title,displayMetric(key,websiteValue(site,event)),key));
 const details=node("a","تفاصيل قياس الموقع","report-detail-link");
 details.href="?tab=website&detail=advanced";details.addEventListener("click",openReportLink);
 panel.append(grid,details);
 if(site===undefined)panel.append(node("p","تعذرت قراءة قياس الموقع. استخدم زر تحديث لإعادة المحاولة.","note"));
 if(!includeDetails)return panel;
 const properties=Array.isArray(site?.properties)?site.properties:[];
 if(properties.length) {
  const data=properties.map(row=>[row.label??row.property??row.property_id,num(numeric(row.n??row.count))]).filter(([label])=>label);
  panel.append(collapsibleReport(tablePanel("نشاط صفحات العقارات",["العقار","المشاهدات"],data),"property-activity"));
 }
 panel.append(websiteDailyReport(site));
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
   button.className="campaign-name";
   button.title=name;
   button.onclick=()=>{opened=opened===id?"":id;render();[...report.querySelectorAll("button[data-key]")].find(b=>b.dataset.key===id)?.focus();};
   button.dataset.key=id;campaign.append(button,node("div",labels[entry.source],"note"));row.append(campaign);
   for(const value of [latest?.status||"غير متاح",spend(group,false),num(sum(group,"impressions")),num(sum(group,"clicks")),...Object.keys(contacts).map(field=>displayMetric(field,sum(conversions,field)))]) row.append(node("td",value));
   body.append(row);
   if(opened===id){
    const detail=node("div",null,"campaign-detail");
    detail.append(node("b",name),node("p","المعرّف "+key+" · "+dayName(group[0]?.day??conversions[0]?.day,latest?.day??conversions.at(-1)?.day)));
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
 return collapsibleReport(box,"campaigns");
}

const websiteEvents={
 website_page_view:["مشاهدات الموقع","impressions"],
 landing_page_view:["مشاهدات الهبوط","landing"],
 property_page_view:["مشاهدات العقارات","impressions"],
 property_details_view:["مشاهدات تفاصيل العقارات","impressions"],
 phone_button_click:["نقرات الهاتف","phone"],
 whatsapp_button_click:["نقرات واتساب","whatsapp"],
 video_play:["تشغيل الفيديو","clicks"]
};
const trafficNames={...labels,google:"Google",direct:"مباشر",other:"أخرى أو غير مصنّفة"};
const websiteFilters={property:"",source:"",campaign:"",event:"",test:"no"};
let websiteAutoRefresh;
let websiteRequest, websiteHistoryExpanded=false;
const isWebsite=()=>active==="website";
function websiteDayData(site){
 const byDay=new Map();
 for(const row of site?.days??[]){
  if(!byDay.has(row.label))byDay.set(row.label,{});
  byDay.get(row.label)[row.event_type]=numeric(row.n);
 }
 return [...byDay].sort(([a],[b])=>b.localeCompare(a)).map(([day,counts])=>
  [date(day),...["landing_page_view","website_page_view","phone_button_click","whatsapp_button_click"].map(key=>num(counts[key]??0))]);
}
function websiteDailyReport(site){
 return collapsibleReport(tablePanel("التقارير اليومية للموقع",["التاريخ","مشاهدات الهبوط","مشاهدات الموقع","النقر على الهاتف","النقر على واتساب"],websiteDayData(site)),"website-daily");
}
function websiteBounds(start,end){
 const from=Date.parse(start+"T00:00:00+03:00");
 const through=Math.min(Date.now(),Date.parse(shift(end,1)+"T00:00:00+03:00"));
 return [from,through];
}
async function readWebsite(start,end,filters,signal){
 const [from,through]=websiteBounds(start,end);
 if(through<=from)throw Error("تعذرت قراءة الفترة.");
 const windowLength=32*86400000;
 const read=async (first,last)=>{
  const records=await rpc("safwat_v2_live",{
   from_time:new Date(first).toISOString(),through_time:new Date(last).toISOString(),
   include_test:filters.test==="yes",property_filter:filters.property||null,source_filter:filters.source||null,
 ...(filters.campaign?{campaign_filter:filters.campaign}:{}),...(filters.event?{event_filter:filters.event}:{})
  },signal);
  if(!records?.counts||!Array.isArray(records.stream))throw Error("تعذرت قراءة الأحداث.");
  return records;
 };
 let cursor=Math.max(from,through-windowLength);
 const latest=await read(cursor,through);
 const firstSeen=Date.parse(latest.first_seen);
 const first=Number.isFinite(firstSeen)?Math.max(from,firstSeen):from;
 if(cursor<=first||latest.first_seen===null)return latest;
 const parts=[latest];
 while(cursor>first){
  const next=Math.max(first,cursor-windowLength);
  parts.push(await read(next,cursor));
  cursor=next;
 }
 const combine=(rows,key)=>{
  const grouped=new Map();
  for(const row of rows){
   const id=key(row);
   grouped.set(id,{...row,n:Number(row.n)+(grouped.get(id)?.n??0)});
  }
  return [...grouped.values()];
 };
 const rows=key=>parts.flatMap(part=>part[key]??[]);
 const options=key=>[...new Set(parts.flatMap(part=>part.options?.[key]??[]))].sort();
 return {
  ...latest,
  counts:Object.fromEntries(combine(parts.flatMap(part=>Object.entries(part.counts).map(([label,n])=>({label,n}))),row=>row.label).map(row=>[row.label,row.n])),
  days:combine(rows("days"),row=>JSON.stringify([row.label,row.event_type])),
  hours:combine(rows("hours"),row=>row.hour).sort((a,b)=>a.hour-b.hour),
  properties:combine(rows("properties"),row=>row.label).sort((a,b)=>b.n-a.n),
  sources:combine(rows("sources"),row=>row.label).sort((a,b)=>b.n-a.n),
  options:{properties:options("properties"),campaigns:options("campaigns")},
  limited:parts.some(part=>part.properties?.length===50||part.options?.properties?.length===100||part.options?.campaigns?.length===100),
  stream:rows("stream").sort((a,b)=>Date.parse(b.event_timestamp)-Date.parse(a.event_timestamp)||String(b.event_id).localeCompare(String(a.event_id))).slice(0,25)
 };
}
function websiteFilter(form,key,label,choices,empty){
 const pair=node("label",label), select=node("select");
 select.name=key;
 if(empty)select.append(new Option(empty,""));
 for(const [value,name] of choices)select.append(new Option(name,value));
 if(websiteFilters[key]&&![...select.options].some(option=>option.value===websiteFilters[key]))select.append(new Option(websiteFilters[key],websiteFilters[key]));
 select.value=websiteFilters[key];
 pair.append(select);form.append(pair);
 return select;
}
function updateWebsiteOptions(select,values){
 const current=select.value;
 select.replaceChildren(select.options[0],...[...new Set([...values,...(current?[current]:[])])].map(value=>new Option(value,value)));
 select.value=current;
}
function websiteBreakdown(title,label,rows){
 return collapsibleReport(tablePanel(title,[label,"المشاهدات"],rows.map(([name,value])=>[name,num(numeric(value))])),"website-"+title.replace(/\s+/g,"-"));
}
function websiteLandingPages(stream){
 const pages=Map.groupBy(stream.filter(row=>row.landing_path||row.event_type==="landing_page_view"&&row.page_path),row=>(row.landing_path??row.page_path).split(/[?#]/)[0]);
 const panel=section("صفحات الهبوط");
 panel.append(node("p","من آخر الأحداث المسجلة ضمن الفترة.","note"));
 for(const [path,events] of pages){
  const detail=node("details");
  detail.append(node("summary",path+" · "+num(events.filter(row=>row.event_type==="landing_page_view").length)));
  for(const [type,items] of Map.groupBy(events,row=>row.event_type))detail.append(node("p",(websiteEvents[type]?.[0]??"حدث موقع")+" · "+num(items.length)));
  panel.append(detail);
 }
 if(!pages.size)panel.append(node("p","لا توجد صفحات هبوط في السجل المعروض.","note"));
 return collapsibleReport(panel,"landing-pages");
}
function websiteStream(stream){
 const grid=node("div",null,"website-history"), toggle=node("button");
 toggle.type="button";
 function update(){
  const count=websiteHistoryExpanded?25:5;
  const panel=tablePanel("آخر الأحداث",["الصفحة","نوع الحدث","المصدر","التاريخ والوقت"],stream.slice(0,count).map(row=>[
   String(row.page_path??row.landing_path??"غير محددة").split(/[?#]/)[0],
   websiteEvents[row.event_type]?.[0]??"حدث موقع",
   trafficNames[row.campaign_source]??row.campaign_source??"غير محدد",stamp(row.event_timestamp)
  ]));
  if(stream.length>5){
   toggle.textContent=websiteHistoryExpanded?"عرض أحداث أقل":"عرض المزيد من الأحداث";
   toggle.setAttribute("aria-expanded",String(websiteHistoryExpanded));
   panel.append(toggle);
  }
  grid.replaceChildren(collapsibleReport(panel,"website-events"));
 }
 toggle.onclick=()=>{websiteHistoryExpanded=!websiteHistoryExpanded;update();toggle.focus();};
 update();
 return grid;
}
function advancedWebsite(){
 const panel=section("قياس الموقع");
 panel.classList.add("website-measurement");
 const heading=node("header",null,"website-measurement-header");
 heading.append(panel.firstElementChild);
 const form=node("form",null,"filters website-filters"), state=node("p",null,"note"), results=node("div",null,"website-detail");
 state.setAttribute("role","status");
 const property=websiteFilter(form,"property","العقار",[],"كل العقارات");
 websiteFilter(form,"source","المصدر",Object.entries(trafficNames),"كل المصادر");
 const campaign=websiteFilter(form,"campaign","حملة الموقع",[],"كل الحملات");
 websiteFilter(form,"event","نوع الحدث",Object.entries(websiteEvents).map(([key,[name]])=>[key,name]),"كل الأحداث");
 const test=websiteFilter(form,"test","نوع البيانات",[["no","استبعاد أحداث الاختبار"],["yes","تضمين أحداث الاختبار"]]);
 test.value=websiteFilters.test||"no";
 const apply=node("button","تطبيق فلاتر الموقع","primary-action");apply.type="submit";form.append(apply);
 panel.append(heading,form,state,results);
 async function load(initial){
  websiteRequest?.abort();
  const request=websiteRequest=new AbortController();
  const {start,end}=model;
  const filters={...websiteFilters};
  const isCurrent=()=>!request.signal.aborted&&isWebsite()&&panel.isConnected;
  if(initial)state.textContent="جارٍ قراءة أحداث الموقع…";
  try{
   const data=await readWebsite(start,end,filters,request.signal);
   if(!isCurrent())return;
   updateWebsiteOptions(property,data.options?.properties??[]);
   updateWebsiteOptions(campaign,data.options?.campaigns??[]);
   state.textContent=dayName(start,end)+(filters.test==="yes"?" · تشمل الاختبار":"")+(data.limited?" · بعض الفلاتر جزئية":"");
   const cards=node("div",null,"cards kpi-grid website-summary");
   for(const [event,[title,key]] of Object.entries(websiteEvents)) cards.append(card(title,displayMetric(key,websiteValue(data,event)),key));
   const analysis=node("div",null,"website-analysis");
   analysis.append(contactDistribution({
    phone:websiteValue(data,"phone_button_click"),
    whatsapp:websiteValue(data,"whatsapp_button_click"),
    label:"نقرات قياس الموقع"
   }),websiteDailyReport(data));
   const breakdown=node("div",null,"report-pair website-breakdown");
   breakdown.append(
    websiteBreakdown("أوقات مشاهدة الموقع","ساعة الرياض",(data.hours??[]).map(row=>[String(row.hour).padStart(2,"0")+":00",row.n])),
    websiteBreakdown("مصادر الهبوط","المصدر",(data.sources??[]).map(row=>[trafficNames[row.label]??row.label,row.n])),
    websiteBreakdown("نشاط صفحات العقارات","العقار",(data.properties??[]).map(row=>[row.label,row.n])),
    websiteLandingPages(data.stream)
   );
   results.replaceChildren(cards,analysis,breakdown,websiteStream(data.stream));
  }catch{
   if(!isCurrent())return;
   state.textContent="تعذرت قراءة أحداث الموقع. استخدم التحديث لإعادة المحاولة.";
   if(initial)results.replaceChildren();
  }
 }
 form.onsubmit=event=>{
  event.preventDefault();Object.assign(websiteFilters,Object.fromEntries(new FormData(form)));
  websiteHistoryExpanded=false;void load(true);
 };
 websiteAutoRefresh=()=>{if(panel.isConnected&&!document.hidden&&!results.contains(document.activeElement))void load(false);};
 queueMicrotask(()=>void load(true));
 return panel;
}

setInterval(()=>{if(isWebsite()&&model)websiteAutoRefresh?.();},30000);

const pixelSelections=new Map();
const pixelTitles={PageView:"مشاهدة صفحة",Pageview:"مشاهدة صفحة",PAGE_VIEW:"مشاهدة صفحة",Contact:"تواصل",PhoneClick:"الهاتف",WhatsAppClick:"واتساب",CUSTOM_EVENT_1:"الهاتف",CUSTOM_EVENT_2:"واتساب"};
function pixelDetails(entry,scoped){
 const panel=section("أحداث Pixel المستلمة");
 if(!entry?.pixel.length){
  panel.append(node("p",scoped?"لقطات Pixel غير منسوبة إلى الحملة المختارة.":"لا توجد لقطة موثقة متاحة لهذا المصدر.","note"));
  return panel;
 }
 const snapshotKey=row=>JSON.stringify([row.pixel_id??null,row.period_from??null,row.period_through??null,row.report_timezone??null,row.domain_scope??null]);
 const groups=Map.groupBy(entry.pixel,snapshotKey);
 const windows=[...groups.keys()].sort((a,b)=>{
  const [,af,at]=JSON.parse(a),[,bf,bt]=JSON.parse(b);
  return String(bt??"").localeCompare(String(at??""))||String(bf??"").localeCompare(String(af??""));
 });
 const label=node("label","فترة البيكسل الأصلية"), select=node("select",null,"trend-metric"), contents=node("div");
 for(const key of windows){
  const [id,start,end,tz,domain]=JSON.parse(key);
  select.append(new Option([start&&end?dayName(start,end):"لقطة بلا نطاق زمني",id,tz,domain].filter(Boolean).join(" · "),key));
 }
 if(groups.has(pixelSelections.get(entry.source)))select.value=pixelSelections.get(entry.source);
 function showPeriod(){
  pixelSelections.set(entry.source,select.value);
  const events=groups.get(select.value);
  const latestByType=Map.groupBy(events,row=>row.event_name);
  const rows=[...latestByType].map(([event,captures])=>{
   const latest=[...captures].sort((a,b)=>String(b.captured_at).localeCompare(String(a.captured_at)))[0];
   return [pixelTitles[event]??event,contactCount(numeric(latest.received_count)),stamp(latest.captured_at)];
  });
  contents.replaceChildren(tablePanel("الأحداث حسب النوع",["الحدث","العدد المستلم","وقت الالتقاط"],rows));
 }
 select.onchange=showPeriod;label.append(select);panel.append(label,contents);showPeriod();
 return panel;
}
function advancedProvider(entries,rows,contact,scope){
 const panel=section("التقارير التفصيلية · "+labels[active]);
 const back=node("a","العودة إلى الملخص","report-detail-link");
 back.href="?tab="+encodeURIComponent(active);back.addEventListener("click",openReportLink);panel.append(back);
 const impressions=sum(rows,"impressions"), clicks=sum(rows,"clicks");
 const currencies=new Set(rows.filter(row=>row.spend!=null).map(row=>row.currency));
 const nativeSpend=sum(rows,"spend");
 const currency=currencies.size===1?[...currencies][0]:null;
 const percent=(ratio)=>new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:2}).format(ratio);
 const ratio=clicks!=null&&impressions>0?percent(clicks/impressions):"غير متاح";
 const costPerClick=nativeSpend!=null&&clicks>0&&currency?amount(nativeSpend/clicks,currency):"غير متاح";
 panel.append(tablePanel("مؤشرات الأداء",["المؤشر","القيمة"],[["نسبة النقر",ratio],["تكلفة النقرة",costPerClick]]));
 const funnel=[["مرات الظهور",impressions],["النقرات",clicks],["مشاهدات الهبوط",sum(contact,"landing")],["الهاتف المنسوب",sum(contact,"phone")],["واتساب المنسوب",sum(contact,"whatsapp")]];
 panel.append(tablePanel("مسار الأداء الإعلاني",["المرحلة","القيمة"],funnel.map(([name,value],index)=>[name,index>2?contactCount(value):num(value)])));
 const groups=Map.groupBy(rows,row=>row.campaignId);
 const spendRows=[...groups].map(([id,items])=>{
  const total=sum(items,"spend");
  const share=currency&&nativeSpend>0&&total!=null?percent(total/nativeSpend):"غير متاح";
  return [items.at(-1)?.name??id,spend(items,false),share];
 });
 panel.append(collapsibleReport(tablePanel("توزيع الإنفاق حسب الحملة",["الحملة","الإنفاق","النسبة"],spendRows),"campaign-spend"));
 if(active!=="google")panel.append(pixelDetails(entries[0],Boolean(scope)));
 return panel;
}
let ownerEditor;
function releaseOwnerEditor(){
 ownerEditor?.controller.abort();
 ownerEditor=undefined;
}
async function renderOwnerProperties(){
 if(ownerEditor?.panel.isConnected)return;
 releaseOwnerEditor();
 const panel=section("إدارة العقارات");
 panel.classList.add("property-editor-panel");
 const status=node("p","جارٍ تحميل إدارة العقارات…");
 status.setAttribute("role","status");
 const host=node("div");
 const root=host.attachShadow({mode:"open"});
 const controller=new AbortController();
 const editor={controller,panel,url:location.href};
 ownerEditor=editor;
 panel.append(status,host);
 report.replaceChildren(panel);
 try{
  const path="/ads-dashboard/properties/";
  const [response,{mountPropertyEditor}]=await Promise.all([
   fetch(path+"editor-template",{signal:controller.signal}),
   import("/ads-dashboard/properties/admin.js")
  ]);
  if(!response.ok)throw Error("تعذّر تحميل محرر العقار.");
  const markup=new DOMParser().parseFromString(await response.text(),"text/html").querySelector("main");
  if(!markup||controller.signal.aborted)return;
  markup.querySelector("h1")?.remove();
  markup.querySelector(".dashboard-bottom-nav")?.remove();
  const preview=markup.querySelector(".published-preview");
  if(preview)preview.href=path+"preview/";
  const style=node("link");
  style.rel="stylesheet";
  style.href=path+"admin.css";
  const disclosure=node("link");disclosure.rel="stylesheet";disclosure.href="/report-disclosure.css";
  const library=markup.querySelector("#listing-library");
  if(library)collapsibleReport(library,"owner-property-library");
  root.append(style,disclosure,markup);
  editor.actions=mountPropertyEditor(root,client,{embedded:true,signal:controller.signal});
  status.remove();
 }catch{
  if(!controller.signal.aborted)status.textContent="تعذّر تحميل محرر العقار. أعد تحميل الصفحة.";
 }
}
function render(){
 if(active==="settings"){renderSettings();return;}
 const {start,end,runs,website,sources,syncFailed}=model;
 if(active==="properties"){
  void renderOwnerProperties();
  return;
 }
 if(isWebsite()){
  report.replaceChildren(advancedWebsite());
  return;
 }
 const scope=appliedCampaigns.get(campaignScope());
 let entries=overview()?sources:sources.filter(x=>x.source===active);
 if(scope)entries=entries.filter(entry=>JSON.parse(scope)[0]===entry.source).map(entry=>{
  const matches=row=>campaignKey(entry.source,row.campaignId)===scope;
  return {...entry,rows:entry.rows.filter(matches),contact:entry.contact.filter(matches),pixel:[]};
 });
 const rows=entries.flatMap(entry=>entry.rows), contactRows=entries.flatMap(entry=>entry.contact);
 const heading=section((overview()?"النظرة العامة":labels[active])+" · "+dayName(start,end));
 const site=website.all;
 const platformTotals=overview()?overviewMetrics(entries):null;
 const contact=platformTotals?{platformTotals}:contactIndicators(entries,contactRows,{start,end,scope});
 const grid=node("div",null,"cards kpi-grid");
 for(const [field,value] of [[cost,spend(rows,overview())],["impressions",num(sum(rows,"impressions"))],["clicks",num(sum(rows,"clicks"))],["landing",num(platformTotals?null:sum(contactRows,"landing"))],["phone",contactCount(contact.phone)],["whatsapp",contactCount(contact.whatsapp)]]){
  const split=platformTotals&&Object.hasOwn(contacts,field);
  const item=card(metrics[field],split?"إجمالي غير متاح":value,field);
  if(split)item.append(overviewMetricSources(platformTotals,field));
  grid.append(item);
 }
 heading.append(grid);
 if(!overview()&&!reviewDetail()){
  const detail=node("a","التقارير التفصيلية","report-detail-link");
  detail.href="?tab="+encodeURIComponent(active)+"&detail=advanced";
  detail.addEventListener("click",openReportLink);heading.append(detail);
 }
 if(syncFailed||entries.some(item=>item.partial.length||item.failures.length||Object.keys(metrics).some(key=>measuredCoverage([item],key))))heading.append(node("small","بيانات جزئية","note"));
 if(!rows.length&&!contactRows.length) heading.append(node("p","لا توجد بيانات إعلانية مؤكدة للفترة المختارة."));
 const days=dailyRows(rows,contactRows,start,end);
 const analysis=node("div",null,"report-pair");
 analysis.append(contactDistribution(contact),overview()?platformComparison(entries):chart(days,rows));
 const tables=node("div",null,"report-pair");
 tables.append(campaigns(entries),dailyReport(days));
 report.replaceChildren(heading,analysis);
 if(overview()){
  report.append(overviewContactEvidence(entries,site,start,end));
  if(!scope){
   const breakdown=node("div",null,"report-pair overview-breakdown");
   breakdown.append(campaigns(entries),platformDetails(entries,runs,website));
   report.append(breakdown,websiteDailyReport(site),websiteSummary(site,false));
   const properties=Array.isArray(site?.properties)?site.properties:[];
   if(properties.length)report.append(collapsibleReport(tablePanel("نشاط صفحات العقارات",["العقار","المشاهدات"],properties.map(row=>[row.label??row.property??row.property_id,num(numeric(row.n??row.count))])),"overview-property-activity"));
   report.append(dailyReport(days));
   return;
  }else {
   const details=node("a","تفاصيل قياس الموقع","report-detail-link");
   details.href="?tab=website&detail=advanced";details.addEventListener("click",openReportLink);
   report.append(details);
  }
 }
 report.append(tables);
 if(!overview()&&reviewDetail())report.append(advancedProvider(entries,rows,contactRows,scope));
}
async function refresh(){
 if(staffAccess!==null&&active==="all"){await staffOverview();return;}
 if(isWebsite()){
  refreshRequest?.abort(); ++generation;
  report.removeAttribute("aria-busy");
  status.textContent="";
  try{const [start,end]=range();model={start,end};render();}catch(error){status.textContent=error.message;}
  return;
 }
 if(staffAccess!==null&&active!=="website"&&!providerOrder.includes(active))return;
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
  staffAccess===null?rpc("safwat_v2_sync_status",{},signal).catch(()=>undefined):undefined,
  ...["all",...Object.keys(labels)].map(source=>staffCan("measurement.read")?readWebsite(start,end,{test:config?.staging===true?"yes":"no",source:source==="all"?"":source},signal).catch(()=>undefined):undefined),
 ]);
 if(token!==generation||signal.aborted)return;
 const websiteBySource=Object.fromEntries(["all",...Object.keys(labels)].map((key,i)=>[key,website[i]]));
 model={start,end,sources,runs:runs??[],syncFailed:runs===undefined,website:websiteBySource};
 status.textContent=sources.some(s=>s.failures.length||s.partial.length)?"بيانات الفترة المطلوبة غير مكتملة.":"";
 report.removeAttribute("aria-busy");setCampaignOptions();render();
}
const companyFields = [
 ["company_name","اسم الشركة"],["official_email","البريد الرسمي","email"],["address","العنوان"],
 ["description","نبذة عن الشركة","textarea"],["primary_phone","الهاتف الرئيسي","tel"],
 ["extra_phones","أرقام إضافية (تفصلها فاصلة)","tel"],["whatsapp","رقم واتساب","tel"],
 ["whatsapp_message","رسالة واتساب الافتراضية","textarea"],["map_url","رابط خريطة المكتب","url"],
 ["tiktok","TikTok","url"],["snapchat","Snapchat","url"],["instagram","Instagram","url"],
 ["facebook","Facebook","url"],["youtube","YouTube","url"],["x","X","url"]
];
let settingsTab="company", settingsGeneration=0;
function sessionControls(){
 const panel=section("الجلسة الحالية");
 const leave=node("button","تسجيل الخروج");
 leave.type="button";
 leave.onclick=async()=>{if((await client.auth.signOut()).error)status.textContent="تعذّر تسجيل الخروج.";};
 panel.append(leave);
 return panel;
}
function renderSettings(){
 if(!staffCan("settings.read")&&!staffCan("accounts.read")){
  report.replaceChildren(sessionControls());return;
 }
 const current=++settingsGeneration;
 if(settingsTab==="staff"&&!staffCan("accounts.read"))settingsTab="company";
 if(settingsTab==="company"&&!staffCan("settings.read"))settingsTab="staff";
 const page=node("div",null,"settings-page");
 const title=node("h1","الإعدادات والصلاحيات");
 const navigation=node("nav",null,"settings-tabs");
 navigation.setAttribute("aria-label","أقسام الإعدادات");
 for(const [key,label] of [["company","بيانات الشركة والموقع"],["staff","الحسابات والصلاحيات"]]){
  if(key==="company"&&!staffCan("settings.read"))continue;
  if(key==="staff"&&!staffCan("accounts.read"))continue;
  const button=node("button",label);
  button.type="button";
  if(key===settingsTab)button.setAttribute("aria-current","page");
  button.addEventListener("click",()=>{settingsTab=key;renderSettings();});
  navigation.append(button);
 }
 const contents=node("div",null,"settings-content");
 contents.setAttribute("aria-busy","true");
 contents.append(node("p","جارٍ تحميل الإعدادات…","note"));
 page.append(title,navigation,contents,sessionControls());
 report.replaceChildren(page);
 const valid=()=>active==="settings"&&current===settingsGeneration;
 const pending=settingsTab==="company"?loadCompany(contents,valid):loadStaff(contents,valid);
 pending.catch(()=>{if(valid())contents.replaceChildren(node("p","تعذر تحميل الإعدادات. أعد فتح القسم للمحاولة مجددًا.","note"));});
}
async function loadCompany(contents,valid){
 const {data,error}=await client.from("safwat_company_profile").select("settings,updated_at").eq("singleton",true).maybeSingle();
 if(error)throw error;
 if(!valid())return;
 let version=data?.updated_at??null;
 const panel=section("بيانات الشركة والموقع");
 const form=node("form",null,"company-form"), status=node("p",null,"note");
 status.setAttribute("role","status");
 for(const [key,label,type="text"] of companyFields){
  const item=node("label",label);
  const field=node(type==="textarea"?"textarea":"input");
  if(type!=="textarea")field.type=type;
  field.name=key;
  field.maxLength=type==="textarea"?3000:512;
  field.value=data?.settings?.[key]??"";
  if(["email","tel","url"].includes(type))field.dir="ltr";
  field.readOnly=!staffCan("settings.update");
  item.append(field);form.append(item);
 }
 const save=node("button","حفظ بيانات الشركة","primary-action");
 save.type="submit";save.hidden=!staffCan("settings.update");
 form.append(save,status);
 form.addEventListener("submit",async event=>{
  event.preventDefault();if(!staffCan("settings.update"))return;save.disabled=true;status.textContent="جارٍ الحفظ…";
  const values=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,String(value).trim()]));
  try{
   const socialDomains={tiktok:["tiktok.com"],snapchat:["snapchat.com"],instagram:["instagram.com"],facebook:["facebook.com","fb.com","fb.me"],youtube:["youtube.com","youtu.be"],x:["x.com","twitter.com"]};
   for(const [key,domains] of Object.entries(socialDomains)){
    if(!values[key])continue;
    let link;
    try{link=new URL(values[key]);}catch{}
    if(!link||link.protocol!=="https:"||link.username||link.password||link.port||
      !domains.some(domain=>link.hostname===domain||link.hostname.endsWith("."+domain))){
     const input=form.elements.namedItem(key);
     input.focus();
     status.textContent="أدخل رابط HTTPS على نطاق "+input.parentElement.firstChild.textContent+".";
     return;
    }
   }
   const result=await client.rpc("safwat_save_company_settings",{data:values,expected_updated_at:version});
   if(result.error)throw result.error;
   version=result.data;status.textContent="تم حفظ بيانات الشركة والموقع.";
  }catch(error){
   status.textContent=error?.code==="22023"?"راجع البريد والأرقام الدولية وروابط HTTPS.":error?.code==="40001"?"تغيرت البيانات في جلسة أخرى. افتح القسم من جديد قبل الحفظ.":"تعذر حفظ البيانات.";
  }finally{save.disabled=false;}
 });
 panel.append(form,node("p","الأرقام بصيغة دولية مثل +966. بيانات هذا القسم معزولة في بيئة الاختبار.","note"));
 const audit=section("سجل التغييرات الإدارية");
 contents.removeAttribute("aria-busy");
 contents.replaceChildren(panel);
 if(!staffCan("audit.read"))return;
 contents.append(audit);
 const history=await client.from("safwat_company_audit").select("changed_keys,changed_at").order("changed_at",{ascending:false}).limit(20);
 if(!valid())return;
 if(history.error)audit.append(node("p","تعذرت قراءة سجل التغييرات.","note"));
 else if(!history.data.length)audit.append(node("p","لا توجد تغييرات مسجلة.","note"));
 else for(const row of history.data)audit.append(node("p",stamp(row.changed_at)+" · "+row.changed_keys.map(key=>companyFields.find(field=>field[0]===key)?.[1]??key).join("، ")));
 collapsibleReport(audit,"company-audit");
}
const staffPermissionGroups=[
 ["النظرة العامة",[["overview.read","عرض"]]],
 ["إدارة الإعلانات",[["advertising.read","عرض التقارير"]]],
 ["قياس الموقع والبيكسلات",[["measurement.read","عرض"]]],
 ["إدارة العقارات",[["properties.read","عرض"],["properties.update","تعديل"],["properties.publish","نشر"],["properties.unpublish","إيقاف النشر"],["properties.delete","حذف"]]],
 ["إضافة ورفع العقار",[["properties.create","إضافة"],["media.upload","رفع الوسائط"],["media.manage","إدارة الوسائط"]]],
 ["إعدادات الشركة",[["settings.read","عرض"],["settings.update","تعديل"]]],
 ["الحسابات والصلاحيات",[["accounts.read","عرض"],["accounts.manage","إدارة الحسابات"],["permissions.manage","إدارة الصلاحيات"],["audit.read","سجل التغييرات"]]],
];
function staffPermissionFields(selected=[]){
 const permissions=node("div",null,"staff-permissions");
 for(const [title,actions] of staffPermissionGroups){
  const group=node("fieldset"), caption=node("legend",title);
  group.append(caption);
  for(const [code,label] of actions){
   const item=node("label"), control=node("input");
   control.type="checkbox";control.name="permissions";control.value=code;control.checked=selected.includes(code);
   item.append(control,document.createTextNode(label));group.append(item);
  }
  permissions.append(group);
 }
 return permissions;
}
function staffProvisionForm(onChanged){
 const sectionElement=section("إدارة الحسابات");
 const reveal=node("button","إنشاء حساب جديد","primary-action");
 reveal.type="button";reveal.setAttribute("aria-expanded","false");
 const editor=node("form",null,"staff-form company-form");
 editor.hidden=true;
 const fields=[["name","اسم الموظف","text"],["email","البريد الإلكتروني","email"],["password","كلمة المرور","password"]];
 let passwordInput;
 for(const [key,title,type] of fields){
  const label=node("label",title), input=node("input");
  input.type=type;input.name=key;input.required=type!=="password";
  if(key==="name")input.maxLength=120;
  if(key==="email"){input.maxLength=254;input.autocomplete="off";input.dir="ltr";}
  if(key==="password"){input.autocomplete="new-password";input.minLength=12;input.dir="ltr";passwordInput=input;}
  label.append(input);editor.append(label);
 }
 const passwordToggle=node("button","إظهار كلمة المرور");
 passwordToggle.type="button";
 passwordToggle.onclick=()=>{
  const hidden=passwordInput.type==="password";
  passwordInput.type=hidden?"text":"password";
  passwordToggle.textContent=hidden?"إخفاء كلمة المرور":"إظهار كلمة المرور";
 };
 editor.append(passwordToggle,node("p","اترك كلمة المرور فارغة عند إسناد صلاحيات إلى حساب موجود ومؤكّد.","note"));
 editor.append(staffPermissionFields());
 const submit=node("button","إنشاء الحساب وتفعيل الصلاحيات","primary-action"), state=node("p",null,"note");
 submit.type="submit";state.setAttribute("role","status");
 editor.append(submit,state);
 reveal.onclick=()=>{
  if(submit.disabled)return;
  editor.hidden=!editor.hidden;
  reveal.setAttribute("aria-expanded",String(!editor.hidden));
  if(editor.hidden){passwordInput.value="";passwordInput.type="password";passwordToggle.textContent="إظهار كلمة المرور";}
  else editor.elements.namedItem("name").focus();
 };
 const messages={
  assigned:"تم إسناد الصلاحيات للحساب المؤكّد.",
  assigned_pending_email_confirmation:"تم حفظ الحساب والصلاحيات. يظل الوصول مغلقًا حتى تأكيد البريد الإلكتروني.",
  assigned_verification_email_pending:"تم حفظ الحساب والصلاحيات، وتعذر إرسال رسالة التأكيد. الوصول يظل مغلقًا.",
  password_required:"أدخل كلمة مرور للحساب الجديد.",
  invalid_fields:"راجع الاسم والبريد وكلمة المرور والأذونات.",
  staff_already_exists:"هذا الموظف مسجّل بالفعل.",
  email_verification_required:"يجب تأكيد البريد الحالي قبل إسناد الصلاحيات.",
  assignment_denied:"تعذر إسناد هذه الصلاحيات.",
  owner_required:"هذه العملية تتطلب صلاحية المالك.",
  sign_in_required:"انتهت الجلسة. سجّل الدخول مرة أخرى.",
  assignment_not_committed:"لم تُحفظ الصلاحيات. يمكنك إعادة المحاولة.",
  staging_not_configured:"إنشاء الحساب غير مفعّل على هذه النسخة.",
 };
 editor.onsubmit=async event=>{
  event.preventDefault();if(submit.disabled)return;
  const values=new FormData(editor);
  const selected=values.getAll("permissions");
  if(!selected.length){state.textContent="اختر صلاحية واحدة على الأقل.";return;}
  submit.disabled=true;state.textContent="جارٍ حفظ الحساب والصلاحيات…";
  try{
   const {data,error}=await client.functions.invoke("project02-staff-provision",{body:{
    name:values.get("name"),email:values.get("email"),password:values.get("password"),permissions:selected,
   }});
   const body=error?.context instanceof Response?await error.context.json().catch(()=>null):data;
   state.textContent=messages[body?.code]??"تعذر تنفيذ الطلب. تحقق من الاتصال وحاول مجددًا.";
   if(!error&&body?.code?.startsWith("assigned")){editor.reset();await onChanged(false);}
  }catch{state.textContent="تعذر تنفيذ الطلب. تحقق من الاتصال وحاول مجددًا.";}
  finally{passwordInput.value="";passwordInput.type="password";passwordToggle.textContent="إظهار كلمة المرور";submit.disabled=false;}
 };
 sectionElement.append(reveal,editor);
 return sectionElement;
}
function staffActions(row,onChanged){
 const details=node("details",null,"staff-actions"), summary=node("summary","إدارة الحساب");
 const editor=node("form",null,"staff-form company-form");
 const label=node("label","اسم الموظف");
 const name=node("input");name.name="name";name.value=row.name;name.required=true;name.maxLength=120;
 label.append(name);editor.append(label,staffPermissionFields(row.permissions));
 const save=node("button","حفظ التعديلات","primary-action");
 const toggle=node("button",row.enabled?"تعليق الحساب":"إعادة التفعيل");toggle.type="button";
 const reset=node("button","إرسال رابط استعادة كلمة المرور");reset.type="button";reset.disabled=!row.confirmed;
 const state=node("p",null,"note");state.setAttribute("role","status");
 editor.append(save,toggle,reset,state);details.append(summary,editor);
 async function submit(action,active){
  save.disabled=true;toggle.disabled=true;reset.disabled=true;
  state.textContent="جارٍ تنفيذ الطلب…";
  try{
   const permissions=new FormData(editor).getAll("permissions");
   const request=action==="reset"?{action,id:row.id}:{action,id:row.id,active,version:row.version,
     name:name.value,permissions};
   const {data,error}=await client.functions.invoke("project02-staff-provision",{body:request});
   const result=error?.context instanceof Response?await error.context.json().catch(()=>null):data;
   if(result?.code==="staff_updated"){await onChanged();return;}
   state.textContent=result?.code==="password_reset_requested"?"طُلب إرسال رابط الاستعادة إلى بريد الموظف.":
    result?.code==="staff_version_changed"?"تغيّر السجل في جلسة أخرى. أعد فتح صفحة الحسابات.":"تعذر تنفيذ الطلب.";
  } catch{state.textContent="تعذر تنفيذ الطلب.";}
  finally{save.disabled=false;toggle.disabled=false;reset.disabled=!row.confirmed;}
 }
 editor.onsubmit=event=>{event.preventDefault();void submit("modify",row.enabled);};
 toggle.onclick=()=>{
  if(!confirm(row.enabled?"تعليق وصول الموظف؟":"إعادة تفعيل وصول الموظف؟"))return;
  name.value=row.name;
  for(const field of editor.querySelectorAll("[name=permissions]"))field.checked=row.permissions.includes(field.value);
  void submit("modify",!row.enabled);
 };
 reset.onclick=()=>{if(confirm("إرسال رابط آمن إلى البريد الإلكتروني المسجّل؟"))void submit("reset");};
 return details;
}
async function loadStaff(contents,valid){
 const [legacy,managed]=await Promise.all([rpc("safwat_settings_staff_directory"),rpc("safwat_staff_managed_directory")]);
 let rows=[...legacy,...managed];
 if(!valid())return;
 const counters=node("div",null,"cards settings-kpis");
 counters.append(card("الحسابات",num(rows.length),"impressions"),card("النشطة",num(rows.filter(row=>row.active).length),"whatsapp"),card("الموقوفة",num(rows.filter(row=>!row.active).length),"spend"));
 const list=section("الحسابات الحالية");
 const field=node("input");
 field.type="search";field.placeholder="ابحث بالبريد الإلكتروني";field.setAttribute("aria-label","ابحث بالبريد الإلكتروني");
 const results=node("ul",null,"staff-directory");
 const roleNames={OWNER_ADMIN:"مالك النظام",DASHBOARD_VIEWER:"مشاهد التقارير"};
 function update(){
  results.replaceChildren();
  for(const row of rows.filter(row=>row.email?.toLowerCase().includes(field.value.trim().toLowerCase()))){
   const item=node("li"), identity=node("div"), email=node("b",row.email);
   email.dir="ltr";identity.append(email,node("small",row.name??roleNames[row.role_name]??row.role_name));
   const state=node("span",row.confirmed===false&&row.enabled?"بانتظار التحقق":row.active?"نشط":"موقوف","staff-status");
   state.dataset.active=String(row.active);
   item.append(identity,state);if(row.id)item.append(staffActions(row,reload));results.append(item);
  }
  if(!results.children.length)results.append(node("li","لا توجد حسابات مطابقة."));
 }
 field.addEventListener("input",update);
 update();list.append(field,results);
 async function reload(rebuild=true){
  if(rebuild){await loadStaff(contents,valid);return;}
  const updated=await rpc("safwat_staff_managed_directory");
  if(!valid())return;
  rows=[...legacy,...updated];
  counters.replaceChildren(card("الحسابات",num(rows.length),"impressions"),card("النشطة",num(rows.filter(row=>row.active).length),"whatsapp"),card("الموقوفة",num(rows.filter(row=>!row.active).length),"spend"));
  update();
 }
 const management=staffProvisionForm(reload);
 const layout=node("div",null,"staff-layout"), directory=node("div");
 directory.append(counters,collapsibleReport(list,"account-directory",{pinned:[field]}));layout.append(directory,management);
 contents.removeAttribute("aria-busy");contents.replaceChildren(layout);
}


let staffAccess=null;
const staffCan=permission=>staffAccess===null||staffAccess.includes(permission);
async function staffOverview(){
 let start,end;
 try{[start,end]=range();}catch(error){status.textContent=error.message;return;}
 const token=++generation;
 report.replaceChildren(node("p","جارٍ تحميل النظرة العامة…","panel"));
 try{
  const data=await rpc("safwat_staff_overview",{start_day:start,end_day:end});
  if(token!==generation)return;
  report.replaceChildren(tablePanel("النظرة العامة · "+dayName(start,end),
   ["المنصة","الحملات","الإنفاق","الظهور","النقرات"],data.map(row=>[
    labels[row.source]??row.source,num(numeric(row.campaign_count)),
    numeric(row.spend)===null?"غير متاح":amount(numeric(row.spend),row.currency),
    num(numeric(row.impressions)),num(numeric(row.clicks)),
   ])));
 }catch{
  if(token===generation)report.replaceChildren(node("p","تعذر تحميل النظرة العامة أو انتهت صلاحية الوصول.","panel"));
 }
}
function staffDraftMedia(row,permissions){
 const panel=section("رفع وسائط المسودة"), editor=node("form",null,"company-form");
 const kind=node("select"), file=node("input");
 const kindLabel=node("label","نوع الوسائط"), fileLabel=node("label","ملف الوسائط");
 for(const [value,label] of [["cover","صورة الغلاف"],["photo","صورة"],["video","فيديو"]]){
  if(value==="cover"&&row.cover&&!permissions.includes("media.manage"))continue;
  const option=node("option",label);option.value=value;kind.append(option);
 }
 kindLabel.append(kind);fileLabel.append(file);
 file.type="file";file.required=true;
 const accepted=()=>{file.accept=kind.value==="video"?"video/mp4,video/webm":"image/jpeg,image/png,image/webp";};
 kind.onchange=accepted;accepted();
 const upload=node("button","رفع الملف ومتابعة الاسترداد","primary-action");
 const pause=node("button","إيقاف الرفع مؤقتًا"),back=node("button","العودة إلى المكتبة");
 pause.type=back.type="button";pause.disabled=true;
 const feedback=node("p",null,"note");feedback.setAttribute("role","status");
 editor.append(kindLabel,fileLabel,upload,pause,back,feedback);panel.append(editor);report.replaceChildren(panel);
 const controller=new AbortController();
 back.onclick=()=>{controller.abort();void staffProperties();};
 editor.onsubmit=async event=>{
  event.preventDefault();
  if(upload.disabled)return;
  const selected=file.files[0],mediaKind=kind.value;
  const suffix={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","video/mp4":"mp4","video/webm":"webm"}[selected?.type];
  if(!suffix||selected.type.split("/")[0]!== (mediaKind==="video"?"video":"image")){
   feedback.textContent="اختر ملفًا من الأنواع المحددة.";return;
  }
  upload.disabled=file.disabled=kind.disabled=true;
  try{
   const [resumable,recovery]=await Promise.all([
    import("/ads-dashboard/properties/resumable.js"),import("/ads-dashboard/properties/media-journal.js"),
   ]);
   if(!selected.size||selected.size>resumable.MAX_MEDIA_BYTES)throw Error("حجم الملف خارج النطاق المسموح.");
   const user=(await client.auth.getSession()).data.session?.user.id;
   if(!user)throw Error("جلسة الموظف منتهية.");
   const session=async()=>{
    if(!panel.isConnected)controller.abort();
    controller.signal.throwIfAborted();
    const current=(await client.auth.getSession()).data.session;
    if(current?.user.id!==user)throw Error("تغيّر حساب الموظف.");
    return current.access_token;
   };
   const bucket="safwat-property-media";
   const prefix=row.slug+"/staff-"+user+"-";
   const journal=await recovery.openMediaJournal(recovery.recoveryScope(config.url,user,row.slug),mediaKind,selected);
   await navigator.locks.request("staff-media-"+user+"-"+row.slug+"-"+journal.digest,{signal:controller.signal},async()=>{
    await session();
    const transfer=(await journal.read())??{path:prefix+crypto.randomUUID()+"."+suffix,offset:0};
    if(!transfer.path.startsWith(prefix))throw Error("ملف الاسترداد لا يطابق نطاق الموظف.");
    if(transfer.complete){
     const {data,error}=await client.storage.from(bucket).download(transfer.path);
     if(error||!data||data.size!==selected.size||await recovery.fingerprint(data)!==journal.digest)
      throw Error("تعذر التحقق من الملف المكتمل.");
    }else{
     await resumable.sendMedia({file:selected,transfer,bucket,config,session,sessionSignal:controller.signal,
      checkpoint:state=>journal.write(state),requestResume:({message})=>{throw Error(message);},
      display:({offset,pause:stop,state})=>{
       pause.disabled=state==="complete";pause.onclick=stop??null;
       feedback.textContent="رفع الملف · "+num(Math.floor(offset*100/selected.size))+"%";
      },
     });
    }
    await session();
    await rpc("safwat_staff_attach_draft_media",{
     target_slug:row.slug,media_kind:mediaKind,media_path:transfer.path,expected_updated_at:row.updated_at,
    },controller.signal);
    journal.remove();
   });
   feedback.textContent="تم رفع الملف وربطه بالمسودة.";
   upload.textContent="تم الرفع، ارجع إلى المكتبة";
   return;
  }catch(error){
   if(!controller.signal.aborted)feedback.textContent=error.message+" اختر الملف نفسه لمتابعة الاسترداد.";
   upload.disabled=file.disabled=kind.disabled=false;
  }finally{pause.disabled=true;pause.onclick=null;}
 };
}
function staffManageMedia(row,permissions){
 const panel=section("ترتيب وإزالة وسائط المسودة");
 const feedback=node("p",null,"note");
 feedback.setAttribute("role","status");
 const groups=[
  {kind:"cover",label:"صورة الغلاف",paths:row.cover?[row.cover]:[]},
  {kind:"photo",label:"الصور",paths:row.photos??[]},
  {kind:"video",label:"الفيديوهات",paths:row.videos??[]},
  {kind:"poster",label:"ملصقات الفيديو",paths:row.posters??[]},
 ];
 const previews=new Map();
 const bucket=client.storage.from("safwat-property-media");
 const listing=node("div");
 const back=node("button","العودة إلى المكتبة");
 back.type="button";back.onclick=()=>void staffProperties();
 panel.append(listing,feedback,back);
 if(permissions.includes("media.upload")){
  const upload=node("button","رفع ملف");upload.type="button";
  upload.onclick=()=>staffDraftMedia(row,permissions);panel.append(upload);
 }
 report.replaceChildren(panel);
 render();
 async function update(group,paths){
  const controls=[...panel.querySelectorAll("button")];
  controls.forEach(control=>{control.disabled=true;});
  feedback.textContent="جارٍ حفظ الوسائط…";
  try{
   row.updated_at=await rpc("safwat_staff_manage_draft_media",{
    target_slug:row.slug,media_kind:group.kind,media_order:paths,
    expected_updated_at:row.updated_at,
   });
   group.paths=paths;
   if(group.kind==="cover")row.cover=paths[0]??"";
   feedback.textContent="تم حفظ ترتيب الوسائط ومرفقات المسودة.";
   if(panel.isConnected)render();
  }catch{
   feedback.textContent="تعذر حفظ الوسائط. حدّث المكتبة وتحقق من صلاحيتك.";
  }finally{controls.forEach(control=>{control.disabled=false;});}
 }
 function render(){
  listing.replaceChildren();
  for(const group of groups){
   const area=node("div");
   area.append(node("h3",group.label));
   if(!group.paths.length){area.append(node("p","لا توجد ملفات مرفقة.","note"));listing.append(area);continue;}
   const items=node("ol");
   for(const [index,path] of group.paths.entries()){
    const item=node("li");
    const name=group.label+" "+num(index+1);
    const label=node("span",name);
    item.append(label);
    if(!previews.has(path))previews.set(path,bucket.createSignedUrl(path,120));
    previews.get(path).then(({data})=>{
     if(!item.isConnected||!data?.signedUrl)return;
     const link=node("a","معاينة");link.href=data.signedUrl;link.target="_blank";link.rel="noopener noreferrer";
     label.after(link);
    }).catch(()=>{});
    for(const [offset,text] of [[-1,"قدّم"],[1,"أخّر"]]){
     if(index+offset<0||index+offset>=group.paths.length)continue;
     const move=node("button",text);move.type="button";
     move.setAttribute("aria-label",text+" "+name);
     move.onclick=()=>{
      const paths=[...group.paths];
      [paths[index],paths[index+offset]]=[paths[index+offset],paths[index]];
      void update(group,paths);
     };
     item.append(move);
    }
    const remove=node("button","إزالة من المسودة");remove.type="button";
    remove.setAttribute("aria-label","إزالة "+name+" من المسودة");
    remove.onclick=()=>{
     if(window.confirm("إزالة "+name+" من المسودة؟"))void update(group,group.paths.filter(value=>value!==path));
    };
    item.append(remove);items.append(item);
   }
   area.append(items);listing.append(area);
  }
 }
}
function staffDraftEditor(row){
 const panel=section(row?"تعديل مسودة":"إنشاء مسودة"), editor=node("form",null,"company-form");
 const fields=[["title","العنوان"],["location","الموقع"],["description","الوصف"]];
 for(const [key,name] of fields){
  const label=node("label",name), field=node(key==="description"?"textarea":"input");
  field.name=key;field.value=row?.[key]??"";field.required=key!=="description";
  field.maxLength={title:150,location:200,description:8000}[key];
  label.append(field);editor.append(label);
 }
 const label=node("label","نوع العقار"), kind=node("select");kind.name="kind";
 for(const value of ["شقة","عمارة","فيلا","دور","أرض","عقار آخر"]){
  const option=node("option",value);option.value=value;kind.append(option);
 }
 if(row)kind.value=row.kind;
 label.append(kind);editor.append(label);
 const save=node("button","حفظ المسودة","primary-action"), state=node("p",null,"note");
 save.type="submit";state.setAttribute("role","status");
 const back=node("button","العودة إلى المكتبة");back.type="button";back.onclick=()=>void staffProperties();
 editor.append(save,back,state);
 const slug=row?.slug??"staff-"+crypto.randomUUID();
 editor.onsubmit=async event=>{
  event.preventDefault();if(save.disabled)return;
  save.disabled=true;
  try{
   const values=new FormData(editor);
   await rpc("safwat_staff_save_property_draft",{
    target_slug:slug,draft_title:values.get("title"),draft_kind:values.get("kind"),
    draft_location:values.get("location"),draft_description:values.get("description"),
    expected_updated_at:row?.updated_at??null,
   });
   await staffProperties();
  }catch{state.textContent="تعذر الحفظ. تحقق من الصلاحية وحدّث بيانات المسودة قبل المحاولة.";}
  finally{save.disabled=false;}
 };
 panel.append(editor);report.replaceChildren(panel);
}
async function staffProperties(){
 const token=++generation;
 const table=section("إدارة العقارات");
 report.replaceChildren(table);
 table.append(node("p","جارٍ تحميل العقارات…","note"));
 try{
  const permissions=await rpc("safwat_staff_effective_permissions",{});
  if(token!==generation)return;
  if(!permissions.includes("properties.read")){clearProtectedView("انتهت صلاحية عرض العقارات.");return;}
  const {data,error}=await client.from("safwat_property_listings").select("title,slug,published,description,location,kind,cover,photos,videos,posters,updated_at").order("slug").limit(100);
  if(token!==generation)return;
  if(error)throw error;
  const library=tablePanel("مكتبة العقارات",["العقار","المرجع","الحالة"],data.map(row=>[row.title,row.slug,row.published?"منشور":"مسودة"]));
  table.replaceChildren(library);
  if(permissions.includes("properties.create")){
   const create=node("button","إنشاء مسودة","primary-action");create.type="button";create.onclick=()=>staffDraftEditor(null);table.prepend(create);
  }
  const rows=table.querySelectorAll("tbody tr");
  const feedback=node("p",null,"note");feedback.setAttribute("role","status");
  table.append(feedback);
  for(const [index,item] of data.entries()){
   const controls=rows[index]?.lastElementChild;
   if(!controls)continue;
   if(!item.published&&permissions.includes("properties.update")){
    const edit=node("button","تعديل "+item.title);edit.type="button";edit.onclick=()=>staffDraftEditor(item);
    controls.append(edit);
   }
   if(!item.published&&permissions.includes("media.upload")){
    const media=node("button","رفع وسائط "+item.title);media.type="button";
    media.onclick=()=>staffDraftMedia(item,permissions);controls.append(media);
   }
   if(!item.published&&permissions.includes("media.manage")){
    const media=node("button","ترتيب وإزالة وسائط "+item.title);media.type="button";
    media.onclick=()=>staffManageMedia(item,permissions);controls.append(media);
   }
   const actions=item.published
    ? [["unpublish","إيقاف نشر"]]
    : [["publish","نشر"],["delete","حذف"]];
   for(const [action,text] of actions){
    if(!permissions.includes("properties."+action))continue;
    const button=node("button",text+" "+item.title);button.type="button";
    button.onclick=async()=>{
     if(button.disabled||!window.confirm(text+" "+item.title+"؟"))return;
     button.disabled=true;
     try{
      await rpc("safwat_staff_change_property_state",{
       target_slug:item.slug,action_name:action,expected_updated_at:item.updated_at,
      });
      if(token===generation)await staffProperties();
     }catch(error){
      if(token===generation)feedback.textContent=error.message.endsWith("(23514)")
       ?"تحقق من حالة العقار والترخيص والوصف وصورة الغلاف."
       :"تعذر تنفيذ الإجراء. تحقق من الصلاحية وحدّث المكتبة.";
     }finally{button.disabled=false;}
    };
    controls.append(button);
   }
  }
  collapsibleReport(library,"staff-property-library");
 }catch{
  if(token===generation) table.replaceChildren(node("p","تعذر تحميل العقارات.","note"));
 }
}
async function connect(){
 const {data}=await client.auth.getSession();
 if(!data.session){form.hidden=false;return;}
 const role=await rpc("safwat_v2_access_role");
 staffAccess=role==="OWNER_ADMIN"?null:((await rpc("safwat_staff_effective_permissions",{}))??[]);
 const supported=["properties.read","advertising.read","measurement.read","overview.read","settings.read"];
 if(staffAccess!==null&&!staffAccess.some(permission=>supported.includes(permission))){clearProtectedView("هذه اللوحة مخصصة للإدارة.");return;}
 byId("settings-open").hidden=false;
 for(const control of sections)control.hidden=staffAccess!==null&&
  (control.dataset.section==="overview"?!(staffCan("overview.read")||staffCan("measurement.read")):
  !staffCan({properties:"properties.read",reports:"advertising.read"}[control.dataset.section]));
 for(const tab of tabs)tab.hidden=!staffCan(tab.dataset.tab==="website"?"measurement.read":"advertising.read");
 form.hidden=true;byId("dashboard").hidden=false;
 const initial=tabFromUrl();
 selectTab(staffAccess!==null&&initial==="all"&&!staffCan("overview.read")?(staffCan("measurement.read")?"website":staffCan("advertising.read")?"tiktok":staffCan("properties.read")?"properties":"settings"):initial);
 if(staffAccess===null)await refresh();
}
function clearProtectedView(message){
 releaseOwnerEditor();
 staffAccess=null;
 ++generation;
 websiteRequest?.abort();websiteAutoRefresh=undefined;
 refreshRequest?.abort();
 model=null; opened=""; campaignPage=0;
 report.replaceChildren();report.removeAttribute("aria-busy");
 byId("dashboard").hidden=true;form.hidden=false;
 status.textContent=message;
}
let staffPermissionCheck=false;
async function recheckStaffPermissions(){
 if(staffAccess===null||staffPermissionCheck||document.hidden)return;
 staffPermissionCheck=true;
 const previous=staffAccess;
 try{
  const current=await rpc("safwat_staff_effective_permissions",{});
  if(staffAccess===previous&&JSON.stringify(current)!==JSON.stringify(previous))await connect();
 }catch{
  if(staffAccess===previous)clearProtectedView("انتهت صلاحية الدخول إلى الإدارة أو تغيرت الأذونات.");
 }finally{staffPermissionCheck=false;}
}
window.addEventListener("focus",()=>void recheckStaffPermissions());
setInterval(()=>void recheckStaffPermissions(),15000);
if(config&&window.supabase){
 const isolatedEmployee=config.staging===true&&new URL(location.href).searchParams.get("session")==="employee";
 client=window.supabase.createClient(config.url,config.publishableKey,isolatedEmployee?{auth:{storageKey:"safwat-staging-employee",storage:sessionStorage,detectSessionInUrl:false}}:undefined);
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
 if((active==="website")!==(value==="website")){
  const keys=["preset","start","end"];
  dateFilters.set(active==="website"?"website":"advertising",keys.map(key=>byId(key).value));
  const saved=dateFilters.get(value==="website"?"website":"advertising")??["all","",""];
  keys.forEach((key,index)=>{byId(key).value=saved[index];});
  const allDates=byId("preset").querySelector('[value="all"]');
  if(allDates)allDates.textContent=value==="website"?"آخر 90 يومًا":"كامل فترة الحملات";
  byId("custom").hidden=byId("preset").value!=="custom";
 }
 if(value!=="properties")releaseOwnerEditor();
 if(staffAccess!==null){
  websiteRequest?.abort();websiteAutoRefresh=undefined;
  refreshRequest?.abort();++generation;model=null;
  if(value==="all"&&!staffCan("overview.read")&&staffCan("measurement.read"))value="website";
  const need=value==="properties"?"properties.read":value==="website"?"measurement.read":
   providerOrder.includes(value)?"advertising.read":value==="all"?"overview.read":null;
  if(value!=="settings"&&(!need||!staffCan(need))){
   active=value;byId("filters").hidden=true;byId("admin-platforms").hidden=true;
   report.replaceChildren(node("p","هذا القسم غير متاح لحسابك.","panel"));return;
  }
  if(value==="properties"){
   active=value;byId("filters").hidden=true;byId("admin-platforms").hidden=true;
   void staffProperties();return;
  }
 }
 websiteRequest?.abort();websiteAutoRefresh=undefined;
 active=value;opened="";campaignPage=0;
 if(providerOrder.includes(value))lastProvider=value;
 const tabName=value;
 for(const tab of tabs){
  if(tab.dataset.tab===tabName)tab.setAttribute("aria-current","page");
  else tab.removeAttribute("aria-current");
 }
 const sectionName=value==="settings"?"overview":value==="properties"?"properties":overview()?"overview":"reports";
 for(const section of sections){
  if(section.dataset.section===sectionName)section.setAttribute("aria-current","page");
  else section.removeAttribute("aria-current");
 }
 if(byId("admin-platforms"))byId("admin-platforms").hidden=["properties","settings"].includes(value);
 byId("filters").hidden=value==="settings";
 byId("campaign").closest("label").hidden=isWebsite()||overview();
 if(value==="settings")byId("settings-open").setAttribute("aria-current","page");else byId("settings-open").removeAttribute("aria-current");
 if(staffAccess!==null&&value==="settings"){renderSettings();}
 else if(staffAccess!==null){void refresh();}
 else if(value==="website"||!model?.sources){void refresh();}
 else {setCampaignOptions();render();}
}
function navigate(value){
 if(value!=="properties"&&ownerEditor?.actions?.hasChanges()&&!confirm("مغادرة محرر العقار؟ قد تُفقد التعديلات غير المحفوظة."))return;
 const url=new URL(location.href);
 url.searchParams.delete("detail");
 url.searchParams.set("tab",value);
 if(url.href!==location.href)history.pushState(null,"",url);
 selectTab(value);
}
tabs.forEach(tab=>tab.onclick=()=>navigate(tab.dataset.tab));
sections.forEach(section=>section.onclick=()=>navigate(section.dataset.section==="reports"?lastProvider:section.dataset.section==="overview"?"all":"properties"));
byId("settings-open").onclick=()=>navigate("settings");
window.addEventListener("popstate",()=>{
 const tab=tabFromUrl();
 if(tab!=="properties"&&ownerEditor?.actions?.hasChanges()&&!confirm("مغادرة محرر العقار؟ قد تُفقد التعديلات غير المحفوظة.")){
  history.pushState(null,"",ownerEditor.url);
  return;
 }
 selectTab(tab);
});
byId("preset").onchange=()=>{byId("custom").hidden=byId("preset").value!=="custom";};
for(const key of ["start","end"])byId(key).oninput=event=>{event.target.value=latn(event.target.value);};
byId("filters").onsubmit=event=>{
 event.preventDefault();
 if(providerOrder.includes(active))appliedCampaigns.set(campaignScope(),byId("campaign")?.value||"");
 refresh();
};
byId("refresh").onclick=refresh;
