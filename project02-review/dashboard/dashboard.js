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
const tabFromUrl = () => {
 const tab = new URL(location.href).searchParams.get("tab");
 return tabs.some(button=>button.dataset.tab===tab) ? tab : "all";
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
let client, active = "all", selectedMetric = cost, generation = 0, opened = "";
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
function card(title,value){
 const el=node("article");el.append(node("span",title),node("b",value));return el;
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
function scopes(entries,key,websiteRows,{start,end}){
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
 add(websiteRows===undefined?"قياس الموقع · تعذّرت القراءة":"نقرات قياس الموقع",websiteValue(websiteRows,websiteFields[key]));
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
function chart(entries,rows,contactRows,start,end){
 const container=section("الأداء اليومي"), label=node("label","المقياس"), choice=node("select");
 for(const [key,title] of Object.entries(metrics)){const option=node("option",title);option.value=key;choice.append(option);}
 choice.value=selectedMetric;choice.onchange=()=>{selectedMetric=choice.value;render();};
 label.append(choice);container.append(label);
 const buckets=[];
 const byDay=Map.groupBy(selectedMetric in contacts?contactRows:rows,row=>row.day);
 const overview=active==="all";
 const currencies=[...new Set(rows.filter(row=>row.spend!=null).map(row=>row.currency))];
 const convert=overview||currencies.length>1;
 for(let day=start;day<=end;day=shift(day,1)){
  const values=byDay.get(day)||[];
  const comparable=selectedMetric===cost&&convert?values.map(row=>({...row,spend:validCurrency(row.spend,row.currency)})):values;
  buckets.push({day,value:sum(comparable,selectedMetric)});
 }
 const top=Math.max(1,...buckets.map(b=>Math.abs(b.value??0)));
 const graph=node("div",null,"chart");graph.setAttribute("aria-label","أعمدة يومية، قابلة للتمرير أفقيًا");graph.tabIndex=0;
 for(const bucket of buckets){
  const column=node("div",null,"column"), plot=node("div",null,"plot");
  if(bucket.value==null) plot.append(node("span","—","missing"));
   else {const bar=node("div",null,bucket.value===0?"bar zero":"bar");bar.style.setProperty("--ratio",Math.abs(bucket.value)/top);plot.append(bar);}
  const value=selectedMetric===cost?amount(bucket.value,convert?"SAR":currencies[0]):displayMetric(selectedMetric,bucket.value);
  column.title=date(bucket.day)+" · "+value;column.append(plot,node("span",date(bucket.day)),node("span",bucket.value==null?"—":value,"bar-value"));graph.append(column);
 }
 container.append(graph,node("p","أيام بقيم مثبتة: "+num(buckets.filter(b=>b.value!=null).length)+" من "+num(buckets.length)+" · — غير متاح","note"));
 return container;
}
function campaigns(entries){
 const box=section("الحملات"), wrap=node("div",null,"table"), table=node("table"), header=node("tr");
 wrap.setAttribute("aria-label","جدول الحملات، قابل للتمرير أفقيًا");wrap.tabIndex=0;
 let campaignDetail;
 for(const title of ["الحملة والمنصة","الحالة","الإنفاق","الظهور","النقرات","مشاهدات الهبوط","الهاتف","واتساب"]) header.append(node("th",title));
 const head=node("thead");head.append(header);table.append(head);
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
 if(active==="website"){
  const panel=section("قياس الموقع · "+dayName(start,end));
  const site=website.all;
  const grid=node("div",null,"cards");
  for(const [event,title] of [["website_page_view","مشاهدات الصفحات"],["landing_page_view","مشاهدات الهبوط"],["phone_button_click","نقرات الهاتف"],["whatsapp_button_click","نقرات واتساب"]]){
   const value=websiteValue(site,event);
   grid.append(card(title,num(value)));
  }
  panel.append(grid);
  if(site===undefined)panel.append(node("p","تعذرت قراءة قياس الموقع. استخدم زر تحديث لإعادة المحاولة.","note"));
  else if(["website_page_view","phone_button_click","whatsapp_button_click"].every(event=>websiteValue(site,event)==null))panel.append(node("p","لا توجد قياسات مؤكدة للفترة المختارة.","note"));
  const details=node("a","تفاصيل قياس الموقع");
  details.className="report-detail-link";
  details.href="?tab=website&detail=advanced";
  details.addEventListener("click",openReportLink);
  panel.append(details);
  report.replaceChildren(panel);
  return;
 }
 const entries=active==="all"?sources:sources.filter(x=>x.source===active);
 const rows=entries.flatMap(entry=>entry.rows), contactRows=entries.flatMap(entry=>entry.contact);
 const heading=section((active==="all"?"نظرة عامة":labels[active])+" · "+dayName(start,end));
 const grid=node("div",null,"cards");
 for(const [field,value] of [[cost,spend(rows,active==="all")],["impressions",num(sum(rows,"impressions"))],["clicks",num(sum(rows,"clicks"))],["landing",num(sum(contactRows,"landing"))]]){
  const item=card(metrics[field],value), partial=measuredCoverage(entries,field);
  if(partial)item.append(node("small",partial,"note"));
  grid.append(item);
 }
 heading.append(grid);
 if(active!=="all"){
  const detail=node("a","التقارير التفصيلية","report-detail-link");
  detail.href="?tab="+encodeURIComponent(active)+"&detail=advanced";
  detail.addEventListener("click",openReportLink);
  heading.append(detail);
 }
 if(active==="all") heading.append(node("p","الإنفاق الإجمالي تقديري بالريال وفق سعر المراجعة الثابت 1 USD = 3.75 SAR. العملات الأصلية في تفاصيل الحملات.","note"));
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
 const site=website[active];heading.append(coverage,node("p",site===undefined?"قياس الموقع المباشر · تعذرت القراءة":"قياس الموقع المباشر · مشاهدات "+num(websiteValue(site,"website_page_view"))));
 if(!rows.length&&!contactRows.length) heading.append(node("p","لا توجد بيانات إعلانية مؤكدة للفترة المختارة."));
 const contact=section("الهاتف وواتساب"), contactGrid=node("div",null,"cards contact");
 contactGrid.append(...["phone","whatsapp"].map(key=>scopes(entries,key,site,{start,end})));contact.append(contactGrid);
 report.replaceChildren(heading,contact,chart(entries,rows,contactRows,start,end),campaigns(entries));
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
 report.removeAttribute("aria-busy");render();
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
 for(const tab of tabs){
  if(tab.dataset.tab===value)tab.setAttribute("aria-current","page");
  else tab.removeAttribute("aria-current");
 }
 if(model)render();
}
tabs.forEach(tab=>tab.onclick=()=>{
 const url=new URL(location.href);
 url.searchParams.delete("detail");
 if(tab.dataset.tab==="all")url.searchParams.delete("tab");
 else url.searchParams.set("tab",tab.dataset.tab);
 if(url.href!==location.href)history.pushState(null,"",url);
 selectTab(tab.dataset.tab);
});
window.addEventListener("popstate",()=>selectTab(tabFromUrl()));
byId("preset").onchange=()=>{byId("custom").hidden=byId("preset").value!=="custom";if(byId("custom").hidden)refresh();};
for(const key of ["start","end"])byId(key).oninput=event=>{event.target.value=latn(event.target.value);};
byId("filters").onsubmit=event=>{event.preventDefault();refresh();};
byId("refresh").onclick=refresh;
byId("sign-out").onclick=async()=>{if((await client.auth.signOut()).error)status.textContent="تعذّر تسجيل الخروج."};

