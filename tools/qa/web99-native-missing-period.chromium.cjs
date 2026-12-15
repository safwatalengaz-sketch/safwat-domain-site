// Run from the repository root in an isolated work directory with Playwright
// and @sparticuz/chromium@131.0.1 installed locally; no real authentication or network.
const { chromium }=require("playwright"), portable=require("@sparticuz/chromium"), fs=require("node:fs"), a=require("node:assert/strict");
const app=fs.readFileSync("ads-dashboard/app.js","utf8"),legacy=fs.readFileSync("ads-dashboard/legacy-view.js","utf8");
const snippet=(s,x,y)=>{const i=s.indexOf(x),j=s.indexOf(y,i);a.ok(i>=0&&j>i);return s.slice(i,j)};
const core=snippet(app,app.includes("function nativeNoteText(")?"function nativeNoteText(":"function nativePixelSnapshots(","async function renderCurrentReport(")+snippet(app,"function measurementCard(","const platformMetrics")+snippet(app,"let nativeRefreshVersion = null;","// A newly received event");
const parentListener=snippet(app,"let snapchatPixelKey = null;","function nativeNoteText(");
const child=legacy.split("\n").find(x=>x.startsWith("const esc="))+"\n"+snippet(legacy,"function snapCards(","function render(){");
const days=["2026-12-10","2026-12-11"], obs=d=>d+"T20:01:00Z";
const row=(d,event,n,zone)=>({pixel_id:"fixture",period_from:d,period_through:d,report_timezone:zone,event_name:event,received_count:n,captured_at:obs(d)});
const setup=`const el=id=>document.getElementById(id), number=new Intl.NumberFormat("ar-SA-u-nu-latn"), date=new Intl.DateTimeFormat("ar-SA",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Riyadh"}), riyadhDay={format:()=> "2026-12-12"},reportDays=()=>["2026-12-10","2026-12-11"],metricIcons={};
function metricIcon(){return document.createElement("i");}
const role="OWNER_ADMIN", generation=1, reportFilters={mode:"7"},campaignSelections={};
const client={rpc:()=>new Promise((resolve,reject)=>{window.release=resolve;window.rejectRead=reject;})};`;
const stale=/الرصد السابق/;
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),headless:true,args:portable.args});
 try{
 const page=await browser.newPage();await page.route("**/*",route=>route.abort());
 for(const width of [390,1366])for(const tab of ["google","tiktok","snapchat"]){
   await page.goto("about:blank");await page.setViewportSize({width,height:820});
   const errors=[];page.on("pageerror",err=>errors.push(err.message));
   const zone=tab==="snapchat"?"GMT+03:00":"UTC+00:00", phone=tab==="snapchat"?"CUSTOM_EVENT_1":"PhoneClick", wa=tab==="snapchat"?"CUSTOM_EVENT_2":"WhatsAppClick";
   const data=tab==="google"?days.map((report_day,i)=>({report_day,phone:i?2:null,whatsapp:i?1:null,phone_observed_at:obs(report_day),whatsapp_observed_at:obs(report_day)})):[row(days[0],wa,2,zone),row(days[1],phone,2,zone),row(days[1],wa,2,zone)];
   const key=d=>tab==="google"?d:["fixture",d,d,zone].join("|");
   await page.setContent('<section id="pixel-receipts"></section><div id="report"></div>');
   await page.addScriptTag({content:setup+"\nconst activeTab="+JSON.stringify(tab)+";\n"+parentListener+"\n"+core+"\nwindow.api={renderGoogleNativeContacts,renderPixelReceipts,refreshNativeCounters};"});
   await page.evaluate(async({tab,child,throwInitial})=>{
     const promise=tab==="google"?api.renderGoogleNativeContacts(1,{mode:"7"}):api.renderPixelReceipts(tab,1);
     if(throwInitial) rejectRead(new Error("fixture initial RPC rejection"));
     else release({data:null,error:{message:"fixture initial RPC error"}});
     const initial=(await promise)??[];
     if(tab!=="snapchat") return;
     const frame=document.createElement("iframe");frame.dataset.integratedSnap="true";frame.setAttribute("sandbox","allow-scripts");frame.pixelKeys=initial.map(x=>x.key);
     const d=JSON.stringify({snap:{pixels:initial,pixelKey:null,pixelInitialError:true}}).replaceAll("<","\\u003c");
     frame.srcdoc='<div id="dashboard"></div><script>const d='+d+';const root=document.getElementById("dashboard");\n'+child+'\nroot.innerHTML=snapPixelMarkup();bindSnapPixelPicker();</'+'script>';
     document.getElementById("report").append(frame);
   },{tab,child,throwInitial:width===390});
   const f=page.frameLocator("iframe");
   const select=tab==="snapchat"?f.locator("#snap-pixel-period"):page.locator("#pixel-receipts select");
   const values=tab==="snapchat"?f.locator(".snap-pixel article strong"):page.locator("#pixel-receipts article b");
   const note=tab==="snapchat"?f.locator(".snap-pixel small"):page.locator("#pixel-receipts small");
   const mock=async data=>{await page.evaluate(data=>{const p=api.refreshNativeCounters();release(data?{data,error:null}:{data:null,error:{message:"fixture failure"}});return p;},data);await page.waitForTimeout(100);};
   a.deepEqual(await values.allTextContents(),["غير متاح","غير متاح"],tab+" first read failure must render unknowns");
   a.match(await note.textContent(),/تعذّ?ر(?:ت)? القراءة|تعذّر قراءة البيكسل/,tab+" first read failure must show a warning");
   await mock(data);
   a.doesNotMatch(await note.textContent(),/تعذّ?ر(?:ت)? القراءة|تعذّر قراءة البيكسل/,tab+" first scheduled refresh must recover");
   if(tab!=="google"){
     const today=new Intl.DateTimeFormat("sv-SE",{timeZone:tab==="snapchat"?"Asia/Riyadh":"UTC",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
     a.equal(await select.inputValue(),key(today),tab+" initial render must select current native day");
     a.deepEqual(await values.allTextContents(),["غير متاح","غير متاح"]);
     a.match(await note.textContent(),/الفترة المحددة غير متاحة/);
   }
   await select.selectOption(key(days[1]));a.deepEqual(await values.allTextContents(),tab==="google"?["2","1"]:["2","2"]);
   await select.selectOption(key(days[0])); 
   const sparse=tab==="google"?data.slice(1):data.filter(row=>row.period_from===days[1]).map(row=>({...row,received_count:9}));
   await mock(sparse);
   a.equal(await select.inputValue(),key(days[0]),tab+" "+width+" silently substituted a different period");
   a.deepEqual(await values.allTextContents(),["غير متاح","غير متاح"]);
   if(tab!=="google"){
     a.match(await note.textContent(),/الفترة المحددة غير متاحة/);
     // A second partial response and then an empty success must not change the date.
     await mock(sparse);
     a.equal(await select.inputValue(),key(days[0]));
   }
   await mock([]);a.equal(await select.inputValue(),key(days[0]));
   a.deepEqual(await values.allTextContents(),["غير متاح","غير متاح"]);
   // Preserve the placeholder after an actual failed refresh too.
   await mock(null);a.match(await note.textContent(),stale);
   const zero=tab==="google"?data.map(row=>row.report_day===days[0]?{...row,phone:0,whatsapp:0}:row):[...data,row(days[0],phone,0,zone)];
   await mock(zero);a.equal(await select.inputValue(),key(days[0]));
   a.deepEqual(await values.allTextContents(),tab==="google"?["0","0"]:["0","2"]);
   a.doesNotMatch(await note.textContent(),/الفترة المحددة غير متاحة|الرصد السابق/);
   if(tab!=="google"){
     const today=new Intl.DateTimeFormat("sv-SE",{timeZone:tab==="snapchat"?"Asia/Riyadh":"UTC",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
     await select.selectOption(key(today));
     a.deepEqual(await values.allTextContents(),["غير متاح","غير متاح"]);
     await mock([...zero,row(today,phone,0,zone),row(today,wa,3,zone)]);
     a.equal(await select.inputValue(),key(today));
     a.deepEqual(await values.allTextContents(),["0","3"]);
     a.doesNotMatch(await note.textContent(),/الفترة المحددة غير متاحة|الرصد السابق/);
   }
   a.deepEqual(errors,[]);
   console.log(width+" "+tab+" passed: sparse, empty, failed, and original day returns with explicit zero");
   page.removeAllListeners("pageerror");
 }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
