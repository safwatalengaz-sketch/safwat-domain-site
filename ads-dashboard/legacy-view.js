
"use strict";
const fmt=(v,dec=0)=>v==null?"—":Number(v).toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});
const val=(v,dec=0)=>"<bdi>"+fmt(v,dec)+"</bdi>";
const pct=v=>v==null?"—":"<bdi>"+fmt(v,2)+"%</bdi>";
const rate=(x,y,f=100)=>x==null||!(y>0)?null:x/y*f;
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dayShort=d=>d.slice(8)+"/"+d.slice(5,7);
function candleGroups(points){
 const result=[];
 let i=0;
 while(i<points.length){
  const take=points.length-i===3?3:2;
  result.push(points.slice(i,i+take));
  i+=take;
 }
 return result.map(group=>{
  const first=group[0], last=group.at(-1);
  return {start:first.date,end:last.date, open:first.value,close:last.value,high:Math.max(...group.map(x=>x.value)),low:Math.min(...group.map(x=>x.value)),points:group};
 });
}
let activeChart;
function drawGraph(canvas,points,metric,mode){
 const container=canvas.parentElement, overlay=container.querySelector(".chart-buttons"), out=container.nextElementSibling;
 const finance=metric==="spend", digits=finance?2:0;
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 const ratio=window.devicePixelRatio||1;
 canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 const ctx=canvas.getContext("2d");
 ctx.scale(ratio,ratio);
 const style=getComputedStyle(canvas);
 const color=(p)=>style.getPropertyValue(p).trim();
 const pad={l:w<420?38:52,r:13,t:8,b:31};
 const inner=w-pad.l-pad.r, plotH=h-pad.b-pad.t;
 ctx.font=(w<420?"10":"11")+"px Tahoma, Arial, sans-serif";
 ctx.textBaseline="middle"; ctx.direction="ltr";
 const c=mode==="candles";
 const groups=c?candleGroups(points):[];
 const scaleBase=Math.max(1,...points.map(p=>p.value));
 const mag=10**Math.floor(Math.log10(scaleBase/4));
 const step=Math.ceil(scaleBase/4/mag)*mag, top=step*4;
 const py=v=>pad.t+plotH*(1-v/top);
 const xline=i=>pad.l+inner*(i+.5)/points.length;
 const axis=color("--line"), soft=color("--muted");
 for(let i=0;i<=4;i++){
  const y=py(step*i);
  ctx.strokeStyle=axis;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(pad.l,y);ctx.lineTo(w-pad.r,y);ctx.stroke();
  ctx.fillStyle=soft;ctx.textAlign="right";ctx.fillText(fmt(step*i),pad.l-6,y+3);
 }
 const pointsForFocus=[];
 if(c){
  let offset=0;
  groups.forEach((g,i)=>{
   const x=pad.l+inner*(offset+g.points.length/2)/points.length;
   offset+=g.points.length;
   const tint=g.close>g.open?color("--pos"):g.close<g.open?color("--neg"):color("--gold");
   const body=Math.min(29,inner/groups.length*.20);
   ctx.lineWidth=1.6;ctx.strokeStyle=tint;
   ctx.beginPath();ctx.moveTo(x,py(g.high));ctx.lineTo(x,py(g.low));ctx.stroke();
   ctx.fillStyle=tint;
   const y=Math.min(py(g.open),py(g.close));
   ctx.fillRect(x-body/2,y-1,body,Math.max(3,Math.abs(py(g.open)-py(g.close))+2));
   const label=dayShort(g.start)+(g.start===g.end?"":" – "+dayShort(g.end));
   ctx.fillStyle=soft;ctx.textAlign="center";ctx.fillText(label,x,h-12);
   pointsForFocus.push({x,width:inner*g.points.length/points.length,items:[["الفترة",label],["أول يوم",fmt(g.open,digits)],["أعلى يوم",fmt(g.high,digits)],["أدنى يوم",fmt(g.low,digits)],["آخر يوم",fmt(g.close,digits)]]});
  });
 }else{
  const tint=color("--accent");
  if(points.length>1){
   ctx.beginPath();points.forEach((p,i)=>{const x=xline(i),y=py(p.value);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
   ctx.lineTo(xline(points.length-1),py(0));ctx.lineTo(xline(0),py(0));ctx.closePath();ctx.fillStyle=tint+"22";ctx.fill();
   ctx.strokeStyle=tint;ctx.lineWidth=2.2;ctx.beginPath();
   points.forEach((p,i)=>{const x=xline(i),y=py(p.value);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
  }
  points.forEach((p,i)=>{
   const x=xline(i),y=py(p.value), label=dayShort(p.date);
   ctx.fillStyle=tint;ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill();
   ctx.fillStyle=soft;ctx.textAlign="center";ctx.fillText(label,x,h-12);
   pointsForFocus.push({x,width:inner/points.length,items:[["اليوم",label],[finance?currencyUnit():"العدد",fmt(p.value,digits)]]});
  });
 }
 const show=i=>{
  const item=pointsForFocus[i];
  if(!item)return;
  out.innerHTML=item.items.map(([u,v])=>"<div><small>"+u+"</small><b><bdi>"+v+"</bdi></b></div>").join("");
 };
 overlay.replaceChildren(...pointsForFocus.map(({x,width,items},i)=>{
  const b=document.createElement("button");
  b.type="button";b.className="chart-point";
  b.style.left=x+"px";b.style.width=Math.max(16,width-5)+"px";
  b.setAttribute("aria-label",items.map(([n,v])=>n+" "+v).join("، "));
  for(const event of ["focus","mouseenter","click"])b.addEventListener(event,()=>show(i));
  return b;
 }));
 show(pointsForFocus.length-1);
}


const d=JSON.parse(document.getElementById("dataset").textContent);
const root=document.getElementById("dashboard");
const topbar=document.getElementById("top");
const names={tiktok:"تيك توك",snapchat:"سناب شات",google:"جوجل"};
const title={tiktok:"حملة شقق الملك فهد",snapchat:"إعلانات سناب شات",google:"إعلانات جوجل"};
const themes={tiktok:"#62dbc3",snapchat:"#f0cc83",google:"#8cbbff"};
const prefs={tiktok:{period:"life"},snapchat:{period:"recent"},google:{period:"recent"}};
const scr={type:"candles",metric:"spend"};
const platforms=Object.keys(names);
const variants={tiktok:"life",snapchat:"recent",google:"recent"};
const label=(q)=>q.label??(q.from===q.to?dayShort(q.from):dayShort(q.from)+" – "+dayShort(q.to));
const band=(v,c)=>'<span class="track"><i style="width:'+Math.max(0,Math.min(100,v??0))+'%;--bar:'+c+'"></i></span>';
const stat=(name,value)=>'<div class="stat"><span>'+name+'</span><strong>'+value+'</strong></div>';
const empty=label=>'<div class="empty">'+label+'</div>';
const marker=(name,pick,selected)=>'<button type="button" data-pick="'+pick+'" aria-pressed="'+(selected===pick)+'">'+name+'</button>';
const count=(v)=>val(v);
const currencyUnit=()=>d.reportCurrency==="USD"?"USD":"ر.س";
const sar=(v)=>v==null?"—":val(v,2)+' <span class="unit">'+currencyUnit()+'</span>';
const fx=(p,v)=>v==null?null:p==="snapchat"&&!d.reportCurrency?d.fx*v:v;
const periodNote=(p,period)=>d.reportCurrency?"":period.id!==variants[p]?"":p==="tiktok"?"04:15 الرياض":p==="snapchat"?"04:01 الرياض":"28/11 · الرياض";
const currencyNote=(p)=>d.reportCurrency?" · "+d.reportCurrency:p==="snapchat"?" · USD × 3.75":"";
const prettyStatus=(c)=>c.status?.split("·")[0].trim()??"";
function delta(last,prev,isCost=false){
 if(last==null||prev==null)return '<span class="delta-label">—</span>';
 const change=Math.round((last-prev)*100)/100;
 const cl=change>0?"up":change<0?"down":"zero";
 const v=isCost?sar(Math.abs(change)):val(Math.abs(change));
 return '<span class="'+cl+'">'+(change>0?"↑ ":change<0?"↓ ":"→ ")+v+'</span>';
}
function gauge(label,n,style){
 return '<div class="ringblock"><div class="ring" style="--portion:'+Math.min(n??0,100)+'%;--c:'+style+'"><b>'+pct(n)+'</b></div><small>'+label+'</small></div>';
}
function indicators(p,s){
 const ctr=rate(s.clicks,s.impressions), land=rate(s.lpv,s.clicks);
 const conv=rate(s.primary??s.otherConversions??s.phone,s.clicks);
 return '<section class="pane"><div class="subhead"><h2>النسب</h2><span class="small">%</span></div><div class="rings">'+gauge("نقرات / ظهور",ctr,themes[p])+gauge("هبوط / نقرات",land,"#8cbbff")+gauge("إحالات / نقرات",conv,"#e6ba77")+'</div></section>';
}
function eventSection(p,s){
 if (d.reportCurrency) return '<section class="pane"><div class="subhead"><h2>مقاييس المصدر</h2></div><div class="rowstats">'+stat("السحب لأعلى",count(s.swipe_ups))+stat("التحويلات",count(s.primary))+'</div></section>';
 const pixel=d.pixels[p]?.current;
 const pageviews=pixel?.pageview;
 const list=p==="tiktok"?[["مشاهدة صفحة",pixel?.pageview],["Contact",pixel?.contact],["واتساب",pixel?.whatsapp],["هاتف",pixel?.phone]]:
 p==="snapchat"?[["مشاهدة صفحة",pixel?.pageview],["واتساب",pixel?.whatsapp],["هاتف",pixel?.phone]]:
 [["مشاهدات",d.ga4.views],["أحداث",d.ga4.eventCount],["أحداث رئيسية",d.ga4.keyEvents]];
 let content='<div class="rowstats">'+list.map(([n,v])=>stat(n,count(v))).join("")+'</div>';
 if(pixel)content+='<div class="source">كل مصادر الموقع · <bdi>'+esc(pixel.window.replace("من إنشاء البيكسل · ",""))+'</bdi></div>';
 else content+='<div class="source">بطاقات GA4 · فترة غير ظاهرة</div>';
 const status=p==="google"?'<div class="ad-status">واتساب: خلل إعداد · الهاتف: بحاجة إلى عناية</div>':"";
 return '<section class="pane"><div class="subhead"><h2>'+(p==="google"?"قياس الموقع · GA4":"أحداث البيكسل")+'</h2></div>'+content+status+'</section>';
}
function campaignShares(p,rowset,s){
 const spend=fx(p,s.spend);
 const palette=[themes[p],"#8cbbff","#ffb0a1"];
 const rows=rowset.filter(c=>c.spend!=null);
 const base=rows.reduce((a,c)=>a+fx(p,c.spend),0);
 const status=rowset.length===1?'<span class="small">'+esc(prettyStatus(rowset[0]))+'</span>':"";
 const items=rows.map((c,i)=>{
  const amount=fx(p,c.spend), v=rate(amount,base), title=esc(c.name.replace(/^صفوة الإنجاز \| /,"").replace(/^بحث \| صفوة الإنجاز \| /,""));
  return '<div class="barline"><span title="'+title+'">'+title+'</span><b>'+sar(amount)+' <span class="unit">· '+pct(v)+'</span></b>'+band(v,palette[i%palette.length])+'</div>';
 });
 return '<section class="pane"><div class="subhead"><h2>حصة الإنفاق حسب الحملة</h2>'+status+'</div>'+(items.length?'<div class="bars">'+items.join("")+'</div>':empty("—"))+'</section>';
}
function flow(p,s){
 const signal=s.primary??s.otherConversions;
 const attribution=p==="snapchat"&&d.snap ? d.snap.attribution ?? {} : null;
 const landing=attribution ? attribution.platform_landing_page_views : s.lpv;
 const whatsapp=attribution ? attribution.platform_whatsapp_conversions : s.whatsapp;
 const phone=attribution ? attribution.platform_phone_conversions : s.phone;
 const steps=[["الظهور",s.impressions],["النقرات",s.clicks],["مشاهدة الهبوط",landing],...(p==="tiktok"?[["تحويلات التحسين",signal]]:[["واتساب منسوب",whatsapp],["هاتف منسوب",phone]]),...(d.reportCurrency&&p!=="tiktok"?[["تحويلات منسوبة",signal]]:[])];
 const maximum=Math.log1p(s.impressions??0);
 return '<section class="pane"><div class="subhead"><h2>مسار الإعلان</h2></div><div class="flowlist">'+steps.map(([n,v],i)=>'<div><span>'+n+'</span>'+band(rate(Math.log1p(v??0),maximum),i===0?themes[p]:i===1?"#8cbbff":"#efc478")+'<b>'+count(v)+'</b></div>').join("")+'</div></section>';
}
function chartMarkup(series,chosen,effective,hasClicks){
 const availableClicks=hasClicks;
 const possible=series.length>=2;
 const chartName=(chosen==="spend"?"الإنفاق اليومي":chosen==="impressions"?"الظهور اليومي":"النقرات اليومية");
 const dateUnit=chosen==="spend"?currencyUnit():"العدد";
 const control=(id)=>'<div class="seg" data-control="'+id+'">';
 const options=control("metric")+marker("الإنفاق","spend",chosen)+marker("الظهور","impressions",chosen)+(availableClicks?marker("النقرات","clicks",chosen):"")+'</div>';
 const mode=possible?control("type")+marker("شموع","candles",effective)+marker("خط","line",effective)+'</div>':"";
 const guide=possible&&effective==="candles"?'<div class="legend"><span><i class="swatch" style="background:var(--pos)"></i>ارتفاع</span><span><i class="swatch" style="background:var(--neg)"></i>انخفاض</span><span>كل شمعة 2–3 أيام</span></div>':"";
 return '<section class="pane"><div class="subhead"><h2>'+chartName+' <span class="unit">· '+dateUnit+'</span></h2><div class="chart-actions">'+options+mode+'</div></div>'+
 (series.length?'<div class="chart-wrap"><canvas aria-label="'+chartName+'" role="img"></canvas><div class="chart-buttons"></div></div><div class="readout" aria-live="polite"></div>'+guide:empty("السلسلة اليومية غير متاحة"))+'</section>';
}
function snapCards(cards) {
 return '<div class="snap-cards">'+cards.map(card=>'<article><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+esc(card.icon)+'"/></svg><strong>'+esc(card.value)+'</strong><span>'+esc(card.label)+'</span></article>').join("")+'</div>';
}
function snapGroup(title, group) {
 return '<section class="pane snap-group"><h2>'+title+'</h2>'+snapCards(group.cards)+
  (group.status?'<small>'+esc(group.status)+'</small>':'')+'</section>';
}
function snapPixelMarkup() {
 const {pixels}=d.snap;
 const index=Math.max(0,pixels.findIndex(row=>row.key===d.snap.pixelKey));
 const picked=pixels[index];
 const dates=pixels.length?'<select id="snap-pixel-period" aria-label="فترة البيكسل الأصلية">'+pixels.map((row,i)=>
  '<option value="'+esc(row.key)+'" '+(i===index?'selected':'')+'>'+esc(row.label)+'</option>').join('')+'</select>':'';
 const unavailable=[{label:"هاتف",value:"غير متاح",icon:""},{label:"واتساب",value:"غير متاح",icon:""}];
 return '<section class="pane snap-group snap-pixel"><h2>أحداث البيكسل</h2>'+dates+
  (picked && !picked.missing?snapCards(picked.cards):snapCards(unavailable))+
  '<small>'+(picked?.missing?'الفترة المحددة غير متاحة في أحدث قراءة.':picked?'أحدث رصد مستقل لكل حدث · لا يعني اكتمال تغطية اليوم.':d.snap.pixelInitialError?'تعذّر قراءة البيكسل؛ لا توجد قراءة مؤكدة.':'لا توجد لقطة متاحة.')+
  (d.snap.pixelStale?' · تعذّر تحديث البيكسل؛ القيم المعروضة من الرصد السابق.':'')+'</small></section>';
}
function bindSnapPixelPicker() {
 root.querySelector("#snap-pixel-period")?.addEventListener("change",event=>{
  d.snap.pixelKey=event.target.value;
  parent.postMessage({snapPixelKey:d.snap.pixelKey},"*");
  const section=root.querySelector(".snap-pixel");
  if(section) section.outerHTML=snapPixelMarkup();
  bindSnapPixelPicker();
  root.querySelector("#snap-pixel-period")?.focus();
 });
}
function snapchatMeasurements() {
 const {site,contact}=d.snap;
 return '<div class="snap-measurements"><div id="snap-site">'+snapGroup("قياس الموقع",site)+'</div>'+
  snapGroup("تحويلات منسوبة للإعلانات",contact)+snapPixelMarkup()+'</div>';
}
addEventListener("message",event=>{
 if(event.source!==parent || !d.snap) return;
 if(Array.isArray(event.data?.snapSite?.cards)) {
  d.snap.site=event.data.snapSite;
  const section=root.querySelector("#snap-site");
  if(section) section.innerHTML=snapGroup("قياس الموقع",d.snap.site);
 }
 if(Array.isArray(event.data?.snapPixels)) {
  const section=root.querySelector(".snap-pixel");
  const focused=document.activeElement?.id==="snap-pixel-period";
  const prior=d.snap.pixels.find(row=>row.key===d.snap.pixelKey);
  d.snap.pixels=[...event.data.snapPixels];
  d.snap.pixelStale=false;
  d.snap.pixelInitialError=false;
  // Keep the user's actual selection as unavailable, even on an empty success.
  if (prior && !d.snap.pixels.some(row=>row.key===prior.key)) {
   d.snap.pixels.push({key:prior.key,label:prior.label,missing:true});
  }
  if(!d.snap.pixels.some(row=>row.key===d.snap.pixelKey)) d.snap.pixelKey=d.snap.pixels[0]?.key??null;
  if(section) {
   section.outerHTML=snapPixelMarkup();
   bindSnapPixelPicker();
   if(focused) root.querySelector("#snap-pixel-period")?.focus();
  }
 } else if(event.data?.snapPixelError===true) {
  d.snap.pixelStale=true;
  const note=root.querySelector(".snap-pixel small");
  if(note && !note.textContent.includes("تعذّر تحديث البيكسل")) note.textContent+=" · تعذّر تحديث البيكسل؛ القيم المعروضة من الرصد السابق.";
 }
});
function render(){
 const hash=document.body.dataset.platform;
 const p=platforms.includes(hash)?hash:"tiktok";
 const pref=prefs[p], periods=[...d.periods[p]];
 const inventory=d.campaigns.filter(c=>c.p===p&&c.date===periods[0].id);
 if(d.reportCurrency){
   const dates=d.daily[p].map(r=>r.date);
   for(const [length,kind] of [[7,"شهر"],[4,"سنة"]]){
     for(const prefix of [...new Set(dates.map(day=>day.slice(0,length)))]){
       const days=dates.filter(day=>day.startsWith(prefix));
       periods.push({id:prefix,from:days[0],to:days.at(-1),label:kind+" "+prefix});
     }
   }
   const riyadh = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Riyadh"});
   const now = Date.now();
   const today = riyadh.format(now);
   const start = days => riyadh.format(now-(days-1)*86400000);
   periods.splice(1,0,
     {id:"today",from:today,to:today,label:"اليوم"},
     {id:"last7",from:start(7),to:today,label:"آخر 7 أيام"},
     {id:"last30",from:start(30),to:today,label:"آخر 30 يومًا"});
   periods.push({id:"custom",from:pref.from??dates[0],to:pref.to??dates.at(-1),label:"فترة مخصصة"});
 }
 const period=periods.find(q=>q.id===pref.period)??periods[0];
 const inPeriod=row=>row.date>=period.from&&row.date<=period.to;
 const aggregate=items=>Object.fromEntries(["spend","impressions","clicks","swipe_ups","lpv","primary"].map(key=>[
   key,items.length&&items.every(item=>Number.isFinite(item[key]))?items.reduce((sum,item)=>sum+item[key],0):null
 ]));
 const rows=period.total?d.campaigns.filter(c=>c.p===p&&c.date===period.id):inventory.map(c=>{
   const daily=c.daily.filter(inPeriod);
   return {...c,...aggregate(daily),daily};
 }).filter(c=>c.daily.length);
 const selected=pref.campaign?(rows.find(c=>c.key===pref.campaign)??{key:pref.campaign,daily:[]}):null;
 const s=selected??period.total??aggregate(d.daily[p].filter(inPeriod));
 const spend=fx(p,s.spend);
 const daily=d.reportCurrency?(selected?.daily??d.daily[p]).filter(row=>row.date>=period.from&&row.date<=period.to):!selected&&(period.id===variants[p]||p==="tiktok")?d.daily[p].filter(row=>row.date>=period.from&&row.date<=period.to):[];
 const chosen=scr.metric==="clicks"&&!daily.some(r=>r.clicks!=null)?"spend":scr.metric;
 const series=daily.filter(r=>r[chosen]!=null).map(r=>({date:r.date,value:chosen==="spend"?fx(p,r.spend):r[chosen]}));
 const effective=series.length<2?"line":scr.type;
 const completed=d.reportCurrency?daily:daily.filter(r=>r.date!=="2026-11-28");
 const latest=completed.at(-1),prev=completed.at(-2);
 const compare=latest&&prev?"<span class='delta-label'><bdi>"+dayShort(latest.date)+" / "+dayShort(prev.date)+"</bdi></span>":"";
 const kpis=[
 ["الإنفاق",sar(spend),delta(fx(p,latest?.spend),fx(p,prev?.spend),true)],
 ["مرات الظهور",count(s.impressions),delta(latest?.impressions,prev?.impressions)],
 ["نقرات الإعلان",count(s.clicks),delta(latest?.clicks,prev?.clicks)],
 ["نسبة النقر",pct(rate(s.clicks,s.impressions)),"<span class='delta-label'>CTR</span>"],
 ["تكلفة النقرة",sar(rate(spend,s.clicks,1)),"<span class='delta-label'>CPC</span>"]
 ];
 document.documentElement.style.setProperty("--accent",themes[p]);
 topbar.innerHTML='<div class="brand"><img src="data:image/jpeg;base64,'+d.brand+'" alt=""><b>صفوة الإنجاز العقارية</b></div><nav class="tabs" aria-label="منصات الإعلانات">'+platforms.map(id=>'<button type="button" data-platform="'+id+'" aria-selected="'+(id===p)+'">'+names[id]+'</button>').join("")+'</nav><span class="stamp"><bdi>28/11/2026</bdi> · الرياض</span>';
 const picker='<select id="range" aria-label="الفترة">'+periods.map(q=>'<option value="'+q.id+'" '+(q===period?"selected":"")+'>'+label(q)+(q.id==="life"?" · تراكمي":"")+'</option>').join("")+'</select>';
 const choices=d.reportCurrency?inventory:rows;
 const campaigns=choices.length>1?'<select id="campaign" aria-label="الحملة"><option value="">جميع الحملات</option>'+choices.map(c=>'<option value="'+esc(c.key)+'" '+(selected?.key===c.key?"selected":"")+'>'+esc(c.name.replace(/^صفوة الإنجاز \| /,""))+'</option>').join("")+'</select>':"";
 const mark=periodNote(p,period);
 root.innerHTML='<div class="hero-row"><div><h1>'+title[p]+'</h1><div class="meta"><span>'+(p==="tiktok"?"فيديو الجولة الأولى · ":"")+'<bdi>'+label(period)+'</bdi></span>'+(mark?'<span><bdi>'+mark+'</bdi></span>':'')+'</div></div><div class="filters">'+(d.unifiedFilters?"":picker+campaigns)+(period.id==="custom"?'<form id="custom-range"><label>من <input aria-label="من تاريخ" name="from" type="date" required value="'+period.from+'"></label><label>إلى <input aria-label="إلى تاريخ" name="to" type="date" required value="'+period.to+'"></label><button>تطبيق الفترة</button></form>':"")+'</div></div><section class="kpis" aria-label="المؤشرات الرئيسية">'+kpis.map(([n,v,a],i)=>'<article class="kpi '+(i===0?"primary":"")+'"><span class="kpi-label">'+n+'</span><strong>'+v+'</strong><div class="delta">'+a+(i<3&&latest!=null&&prev!=null?compare:"")+'</div></article>').join("")+'</section>'+
 (p==="snapchat"&&d.snap?snapchatMeasurements():"")+'<div class="desk">'+chartMarkup(series,chosen,effective,daily.some(r=>r.clicks!=null))+'<aside class="panelside">'+indicators(p,s)+eventSection(p,s)+'</aside></div><div class="lower">'+campaignShares(p,selected?[selected]:rows,s)+flow(p,s)+'</div>'+
 '<div class="source data-note">'+names[p]+' Ads · <bdi>'+label(period)+'</bdi>'+currencyNote(p)+(p==="google"&&!d.reportCurrency?" · البلاغ 9-1824000042303":"")+'</div>';
 topbar.querySelectorAll("[data-platform]").forEach(b=>b.addEventListener("click",()=>{document.body.dataset.platform=b.dataset.platform;render();}));
 bindSnapPixelPicker();
 root.querySelector("#custom-range")?.addEventListener("submit",event=>{
   event.preventDefault();
   const {from,to}=event.currentTarget.elements;
   to.setCustomValidity(from.value>to.value?"تاريخ النهاية يسبق البداية":"");
   to.reportValidity();
   if(from.value>to.value) return;
   pref.from=from.value;pref.to=to.value;render();
 });
 root.querySelector("#custom-range")?.addEventListener("input",event=>event.currentTarget.elements.to.setCustomValidity(""));
 root.querySelector("#range")?.addEventListener("change",e=>{pref.period=e.target.value;pref.campaign=null;render();root.querySelector("#range").focus();});
 root.querySelector("#campaign")?.addEventListener("change",e=>{pref.campaign=e.target.value;render();root.querySelector("#campaign")?.focus();});
 root.querySelectorAll("[data-control] button").forEach(b=>b.addEventListener("click",()=>{const k=b.parentElement.dataset.control;const selected=b.dataset.pick;scr[k]=selected;render();root.querySelector('[data-control="'+k+'"] [data-pick="'+selected+'"]')?.focus();}));
 const canvas=root.querySelector("canvas");
 activeChart=canvas?()=>drawGraph(canvas,series,chosen,effective):null;
 activeChart?.();
}
addEventListener("hashchange",render);
addEventListener("resize",()=>activeChart?.());
render();

function publishReportHeight() {
 const height = d.snap ? Math.ceil(root.getBoundingClientRect().bottom + window.scrollY) : root.offsetHeight + 28;
 parent.postMessage({reportHeight:height},"*");
}
new ResizeObserver(publishReportHeight).observe(root);
addEventListener("load",publishReportHeight);
if(document.fonts) document.fonts.ready.then(publishReportHeight);
