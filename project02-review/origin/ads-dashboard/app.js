"use strict";

const el = (id) => document.getElementById(id);
const callbackParams = new URLSearchParams(location.hash.slice(1));
const callbackError = callbackParams.get("error_code") || new URLSearchParams(location.search).get("error_code");
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {
  auth: { storage: {
    getItem: (key) => sessionStorage.getItem(key) ?? localStorage.getItem(key),
    setItem(key, value) {
      const persistent = el("remember").checked || localStorage.getItem(key) !== null;
      (persistent ? sessionStorage : localStorage).removeItem(key);
      (persistent ? localStorage : sessionStorage).setItem(key, value);
    },
    removeItem(key) {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    }
  } }
});

let archive;
const requestedTab = new URLSearchParams(location.search).get("tab");
const shellEmbed = window.parent!==window && new URLSearchParams(location.search).get("embed")==="1";
if(shellEmbed){
 document.body.classList.add("review-embedded");
 if(SAFWAT_CONFIG.staging && requestedTab==="website")el("testing").value="yes";
 const resize=new ResizeObserver(()=>{
  const content=document.querySelector("main");
  const height=Math.ceil(content?.getBoundingClientRect().height??0);
  window.parent.postMessage({safwatMeasurementHeight:Math.max(240,height+16)},location.origin);
 });
 const content=document.querySelector("main");
 if(content)resize.observe(content);
}
let activeTab = ["tiktok", "snapchat", "website", "google"].includes(requestedTab) ? requestedTab : "tiktok";
let generation = 0;
let snapchatInvalidSelection = false;
const campaignSelections = {};
let reportFilters = {mode:"7"};
let liveRequest = 0;
let platformSiteRequest = 0;
let historyRequest = 0;
let websiteHistory;
let historyStream = [];
let recovery = false;
let currentUser;
let assets;
let role;
let realtime;
let subscribed = false;
let channelSequence = 0;

function stopRealtime() {
  const channel = realtime;
  realtime = null;
  subscribed = false;
  if (channel) void client.removeChannel(channel);
}

function startRealtime() {
  if (realtime || role !== "OWNER_ADMIN" || !client.channel) return;
  const channel = client.channel("safwat-dashboard-events-" + (++channelSequence));
  realtime = channel;
  channel.on("postgres_changes", {
    event: "INSERT",
    schema: "safwat_measurement",
    table: "events",
    filter: "test_event_flag=eq." + websiteFilters.includeTest
  }, () => { if (realtime === channel) void refreshLive(); }).subscribe((state) => {
    if (realtime !== channel) return;
    subscribed = state === "SUBSCRIBED";
    if (subscribed) void refreshLive();
  });
}
const status = (message) => { el("status").textContent = message; };

function clearReports() {
  document.body.classList.add("auth-mode");
  document.querySelector(".auth-card").append(el("status"));
  stopRealtime();
  role = null;
  snapchatInvalidSelection = false;
  generation++;
  archive = null;
  currentUser = null;
  el("report").replaceChildren();
  el("snapchat-contact-primary")?.remove();
  el("current-report").replaceChildren();
  el("current-report").hidden = true;
  el("pixel-receipts").hidden = true;
  el("pixel-receipts").replaceChildren();
  clearPlatformSite();
  el("contact-history").replaceChildren();
  el("contact-history").hidden = true;
  clearWebsiteHistory();
  for (const id of ["counts", "breakdown", "events", "landing-pages"]) el(id).replaceChildren();
  el("dashboard").hidden = true;
}

async function sessionChanged(event, session) {
  if (event === "PASSWORD_RECOVERY") recovery = true;
  if (!session || recovery) {
    clearReports();
    if (!session) recovery = false;
    el("login").hidden = recovery;
    el("reset").hidden = !recovery;
    el("logout").hidden = !session;
    if (session || event === "INITIAL_SESSION") status(callbackError && !session ? "انتهت صلاحية رابط الاستعادة أو تعذّر فتحه. اطلب رابطًا جديدًا." : "");
    return;
  }
  if (currentUser === session.user.id) return;
  clearReports();
  const version = generation;
  currentUser = session.user.id;
  el("login").hidden = true;
  el("logout").hidden = false;
  status("جارٍ التحقق من صلاحية التقارير…");
  const { data, error } = await client.rpc("safwat_v2_archive");
  if (version !== generation) return;
  if (error || (!data && activeTab !== "website")) {
    currentUser = null;
    status(error?.code === "42501" ? "هذا الحساب غير مخوّل بالوصول إلى التقارير." : "تعذر تحميل التقارير. سجّل الخروج وحاول مجددًا.");
    return;
  }
  const access = await client.rpc("safwat_v2_access_role");
  if (version !== generation) return;
  const noRoleRpc = ["PGRST202", "42883"].includes(access.error?.code);
  role = noRoleRpc ? "EXISTING_ADMIN" : access.data;
  if (!["OWNER_ADMIN", "DASHBOARD_VIEWER", "EXISTING_ADMIN"].includes(role) || (!data && role !== "OWNER_ADMIN")) {
    status("تعذر التحقق من صلاحية الحساب.");
    return;
  }
  el("access").hidden = role !== "OWNER_ADMIN";
  el("property-admin-link").hidden = role !== "OWNER_ADMIN";
  document.querySelector('[data-tab="website"]').hidden = role === "DASHBOARD_VIEWER";
  if (activeTab === "website" && role === "DASHBOARD_VIEWER") activeTab = "tiktok";
  archive = data;
  document.body.classList.remove("auth-mode");
  el("dashboard").before(el("status"));
  el("dashboard").hidden = false;
  status("");
  await selectTab(activeTab);
}

client.auth.onAuthStateChange((event, session) => {
  setTimeout(() => sessionChanged(event, session).catch(() => {
    clearReports();
    status("تعذر التحقق من الجلسة. أعد تحميل الصفحة.");
  }), 0);
});

async function formAction(button, action) {
  button.disabled = true;
  status("جارٍ التنفيذ…");
  try { await action(); } catch { status("تعذر إكمال العملية. حاول مرة أخرى."); }
  finally { button.disabled = false; }
}

el("show-password").onchange = (event) => {
  el("password").type = event.target.checked ? "text" : "password";
};

el("login").onsubmit = (event) => {
  event.preventDefault();
  formAction(event.submitter, async () => {
    const password = el("password").value;
    el("password").value = "";
    const { error } = await client.auth.signInWithPassword({ email: el("email").value.trim(), password });
    if (error) status(error.code === "invalid_credentials" ? "البريد الإلكتروني أو كلمة المرور غير صحيحة." : "تعذر تسجيل الدخول. تحقق من بياناتك وحاول مجددًا.");
  });
};

el("forgot").onclick = (event) => {
  if (!el("email").reportValidity()) return;
  formAction(event.currentTarget, async () => {
    const redirectTo = new URL(location.pathname, location.origin).href;
    const { error } = await client.auth.resetPasswordForEmail(el("email").value.trim(), { redirectTo });
    status(error ? "تعذر إرسال طلب إعادة التعيين. حاول لاحقًا." : "إذا كان البريد مسجلاً، سيصلك رابط لإعادة تعيين كلمة المرور.");
  });
};

el("reset").onsubmit = (event) => {
  event.preventDefault();
  if (!recovery) return;
  formAction(event.submitter, async () => {
    const { error } = await client.auth.updateUser({ password: el("new-password").value });
    if (error) return status("تعذر حفظ كلمة المرور. استخدم رابطًا حديثًا وكلمة مرور مختلفة.");
    el("new-password").value = "";
    await logout();
    status("تم حفظ كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.");
  });
};

async function logout() {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw error;
  recovery = false;
  await sessionChanged("SIGNED_OUT", null);
}

el("logout").onclick = (event) => formAction(event.currentTarget, async () => {
  await logout();
  status("");
});

async function asset(path, read) {
  const response = await fetch(path);
  if (!response.ok) throw Error("Missing report asset");
  return response[read]();
}

window.addEventListener("message", event => {
  const frame = el("report").querySelector("iframe");
  const height = event.data?.reportHeight;
  if (frame && event.source === frame.contentWindow && Number.isFinite(height) && height >= 200 && height <= 12000) {
    frame.style.height = Math.ceil(height) + "px";
  }
});

async function selectTab(tab) {
  activeTab = tab;
  const dashboard = el("dashboard");
  dashboard.dataset.reportTab = tab;
  const nav = dashboard.querySelector(".dashboard-bottom-nav");
  if (["snapchat","google","tiktok"].includes(tab)) dashboard.append(nav);
  else dashboard.prepend(nav);
  const filters = {...reportFilters, campaign:campaignSelections[tab] || null};
  const version = ++generation;
  for (const button of document.querySelectorAll("[data-tab]")) {
    button.setAttribute("aria-current", String(button.dataset.tab === tab));
  }
  el("report").replaceChildren();
  el("snapchat-contact-primary")?.remove();
  el("current-report").replaceChildren();
  el("current-report").hidden = true;
  el("pixel-receipts").hidden = true;
  el("pixel-receipts").replaceChildren();
  clearPlatformSite();
  el("contact-history").replaceChildren();
  el("contact-history").hidden = true;
  clearWebsiteHistory();
  el("website").hidden = tab !== "website";
  el("dashboard-session").hidden = tab !== "website" && role !== "DASHBOARD_VIEWER";
  el("report-meta").hidden = true;
  el("report-meta").open = false;
  el("source").textContent = tab === "website" ? "" : "أرشيف التقارير";
  el("report-title").textContent = {website:"قياس الموقع",google:"إعلانات Google",snapchat:"إعلانات سناب شات",tiktok:"إعلانات TikTok"}[tab];
  if (tab === "snapchat") {
    const mark = document.createElement("img");
    mark.className = "snapchat-platform-mark";
    mark.src = "brand-icons/snapchat-ghost.svg";
    mark.alt = "";
    el("report-title").prepend(mark);
  }
  el("filters").hidden = role !== "OWNER_ADMIN";
  el("campaign-label").hidden = tab === "website";
  document.querySelectorAll(".site-option").forEach(label => { label.hidden = tab !== "website"; });
  el("report-read").textContent = role === "OWNER_ADMIN" ? "جارٍ تحديث البيانات…" : "";
  el("snapchat-applied-range")?.remove();
  if (snapchatInvalidSelection) el("date-error").hidden = tab !== "snapchat";
  if (tab === "snapchat" && role === "OWNER_ADMIN") {
    if (snapchatInvalidSelection) {
      el("report-read").textContent = "";
      return;
    }
    const [from,through] = advertisingReportDays(tab,filters);
    const applied = document.createElement("p");
    applied.id = "snapchat-applied-range";
    if (through < from) applied.textContent = "تبدأ تقارير سناب شات في 22/11/2026.";
    else {
      const dates = document.createElement("bdi");
      dates.dir = "ltr";
      dates.textContent = [from,through].map(day=>day.split("-").reverse().join("/")).join(" – ");
      applied.append("الفترة المطبّقة: ", dates);
    }
    el("report-read").after(applied);
  }
  if (tab === "website") {
    websiteFilters = {...filters, property:el("property").value || null, source:el("traffic").value || null, includeTest:el("testing").value === "yes", campaign:el("website-campaign").value || null};
    startRealtime();
    await refreshLive();
    if (generation === version) el("report-read").textContent = "";
    return;
  }
  const current = role === "OWNER_ADMIN" ? renderCurrentReport(tab, version, filters) : null;
  const contact = role === "OWNER_ADMIN" && tab === "google" && filters.mode === "all"
    ? Promise.resolve(current).then(model => {
        if (generation !== version || activeTab !== tab) return;
        const window = model?.periods.google?.[0];
        return renderContactHistory(tab,version,window ? {...filters,mode:"range",start:window.from,end:window.to} : filters);
      })
    : role === "OWNER_ADMIN" ? renderContactHistory(tab,version,filters) : null;
  const reads = role === "OWNER_ADMIN" ? [
    refreshPlatformSite(filters),contact,
    ...(tab === "tiktok" || tab === "snapchat" ? [renderPixelReceipts(tab,version)] : [])
  ] : [];
  stopRealtime();
  try {
    assets ??= Promise.all([
      asset("legacy-view.css?v=source-measurement", "text"),
      asset("legacy-view.js?v=source-measurement", "text"),
      asset("brand.jpeg", "blob").then((blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }))
    ]);
    const [[css, js, brand], reportModel, supplemental] = await Promise.all([assets, current, Promise.allSettled(reads)]);
    if (generation !== version || activeTab !== tab || !archive) return;
    if (tab === "snapchat" && role === "OWNER_ADMIN") {
      const snapshots = supplemental[2]?.value ?? [];
      renderSnapchatPrimary(filters, snapshots.flatMap(snapshot=>snapshot.contactRows), supplemental[1]?.value, supplemental[0]?.value);
    }
    if (role === "OWNER_ADMIN" && !reportModel) return;
    const [snapFrom,snapThrough] = tab==="snapchat" ? advertisingReportDays(tab,filters) : [];
    const snapshotGroups = (supplemental[2]?.value ?? []).filter(snapshot=>!filters.campaign &&
      (filters.mode==="all" ? snapshot.periodThrough>=snapFrom && snapshot.periodFrom<=snapThrough :
        snapshot.periodFrom===snapFrom && snapshot.periodThrough===snapThrough));
    const snap = tab === "snapchat" && role === "OWNER_ADMIN" ? {
      site: readMetricGroup("platform-site-counts","platform-site-status"),
      contact: readMetricGroup("contact-history","contact-history"),
      attribution:supplemental[1]?.value ?? null,
      pixelKey:snapchatPixelKey,
      pixels:snapshotGroups
    } : null;
    const google = tab === "google" && role === "OWNER_ADMIN" ? {
      site: readMetricGroup("platform-site-counts","platform-site-status"),
      contact: readMetricGroup("contact-history","contact-history"),
      attribution: supplemental[1]?.value ?? null
    } : null;
    const tiktok = tab === "tiktok" && role === "OWNER_ADMIN" ? {
      site: readMetricGroup("platform-site-counts","platform-site-status"),
      contact: readMetricGroup("contact-history","contact-history"),
      pixelKey:tiktokPixelKey,
      pixels:supplemental[2]?.value ?? []
    } : null;
    const data = JSON.stringify({ ...archive, ...reportModel, brand, snap, google, tiktok }).replaceAll("<", "\\u003c");
    const frame = document.createElement("iframe");
    frame.title = "التقرير التاريخي";
    if (snap) {
      frame.dataset.integratedSnap = "true";
      frame.pixelKeys = snap.pixels.map(snapshot => snapshot.key);
    }
    if (google) frame.dataset.integratedGoogle = "true";
    if (tiktok) {
      frame.dataset.integratedTikTok = "true";
      frame.pixelKeys = tiktok.pixels.map(snapshot => snapshot.key);
    }
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:"><style>' + css + '</style><body data-platform="' + tab + '"><header id="top" hidden></header><main id="dashboard"></main><script type="application/json" id="dataset">' + data + '</script><script>' + js + '</script></body></html>';
    el("report").append(frame);
    if (snap || google || tiktok) for (const id of ["platform-site","contact-history","pixel-receipts"]) el(id).hidden = true;
  } catch {
    assets = null;
    if (generation === version && activeTab === tab) {
      if (tab === "google") el("report-read").textContent = "";
      el("source").textContent = "تعذر عرض التقرير.";
    }
  }
}

const number = new Intl.NumberFormat("en-US", {maximumFractionDigits:10});
const wholeContact = new Intl.NumberFormat("en-US", {maximumFractionDigits:0});
const contactFormat = (metric,value) => /phone|whatsapp|الهاتف|واتساب/i.test(metric) ? wholeContact.format(value) : number.format(value);
const date = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Riyadh" });
const metrics = {
  website_page_view: "مشاهدات الموقع",
  landing_page_view: "مشاهدات صفحات الهبوط",
  property_details_view: "مشاهدات تفاصيل العقارات",
  property_page_view: "مشاهدات صفحات العقارات",
  whatsapp_button_click: "نقرات واتساب",
  phone_button_click: "نقرات الاتصال",
  video_play: "تشغيل الفيديو"
};

function options(id, values) {
  const select = el(id);
  const selected = select.value;
  select.replaceChildren(select.options[0], ...values.map((value) => new Option(value, value)));
  if (values.includes(selected)) select.value = selected;
}

function normalizeVisualReport(platform, run, records) {
  const currency = records[0].currency;
  const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!["USD", "SAR"].includes(currency) || records.some(row =>
    row.currency !== currency || !dayPattern.test(row.day) ||
    typeof row.campaign_id !== "string" || row.day < run.coverage_from || row.day > run.coverage_through
  )) return null;

  const keys = {spend:"spend",impressions:"impressions",clicks:"clicks",swipe_ups:"swipe_ups",
    lpv:"landing_page_views",primary:"conversions"};
  const add = (items) => Object.fromEntries(Object.keys(keys).map(key => {
    const values = items.map(item => item[key]);
    return [key, values.length && values.every(Number.isFinite) ? values.reduce((a,b) => a+b,0) : null];
  }));
  const rows = records.map(row => {
    const payload = row.payload ?? {};
    const metrics = Object.fromEntries(Object.entries(keys).map(([key,field]) =>
      [key, Number.isFinite(payload[field]) && payload[field] >= 0 ? payload[field] : null]));
    return {...metrics,date:row.day,key:row.campaign_id,name:String(payload.campaign ?? row.campaign_id)};
  });
  const daily = (items) => Object.entries(Object.groupBy(items,row=>row.date)).sort(([a],[b])=>a.localeCompare(b))
    .map(([date, values])=>({date,...add(values)}));
  const dates = daily(rows).map(row=>row.date);
  const windows = [{id:"recent",from:run.coverage_from,to:run.coverage_through},
    ...dates.map(day=>({id:day,from:day,to:day}))];
  const periods = [];
  const campaigns = [];
  for (const window of windows) {
    const periodRows = rows.filter(row=>row.date>=window.from && row.date<=window.to);
    periods.push({...window,total:add(periodRows)});
    for (const [key, items] of Object.entries(Object.groupBy(periodRows,row=>row.key))) {
      campaigns.push({p:platform,date:window.id,key,name:items[0].name,...add(items),daily:daily(items)});
    }
  }
  return {reportCurrency:currency,periods:{[platform]:periods},unifiedFilters:true,daily:{[platform]:daily(rows)},campaigns};
}

async function renderContactHistory(source, version, filters) {
  const panel = el("contact-history");
  const heading = document.createElement("h2");
  heading.textContent = "تحويلات منسوبة للإعلانات";
  const cards = document.createElement("div");
  cards.className = "cards";
  const status = document.createElement("p");
  status.textContent = "جارٍ التحميل…";
  panel.replaceChildren(heading,cards,status);
  panel.hidden = false;
  const [start,end] = advertisingReportDays(source, filters.mode === "all" && source !== "snapchat" ? {mode:"range",start:riyadhDay.format(new Date(Date.now()-366*86400000)),end:riyadhDay.format(new Date())} : filters);
  if (end < start) {
    status.textContent = "تبدأ فترة تقارير سناب شات في 22 نوفمبر 2026.";
    return;
  }
  const days = (Date.parse(end)-Date.parse(start))/86400000;
  const result = days <= 366 ? await client.rpc("safwat_v2_contact_history",{
    source_name:source,start_day:start,end_day:end,selected_campaign:filters.campaign
  }) : null;
  if (generation !== version || activeTab !== source) return;
  const rows = result?.error ? null : result?.data;
  const attribution = {};
  for (const [key,label,field] of [
    ["phone_button_click","هاتف","platform_phone_conversions"],
    ["whatsapp_button_click","واتساب","platform_whatsapp_conversions"],
    ["landing_page_view","مشاهدات الهبوط","platform_landing_page_views"]
  ]) {
    const values = Array.isArray(rows) ? source === "snapchat" ? canonicalSnapchatAttribution(rows,field) : rows.map(row=>row[field]).filter(Number.isFinite) : [];
    attribution[field] = values.length ? values.reduce((a,b)=>a+b,0) : null;
    cards.append(measurementCard(key,values.length && values.length<rows.length ? label+" · جزئي" : label, attribution[field]));
  }
  status.textContent = !result ? "سجل التحويلات يدعم فترة تصل إلى سنة." :
    result.error ? "تعذّر قراءة التحويلات." : rows?.length ? (filters.mode==="all"?(source==="snapchat"?"سجل التحويلات المتاح منذ 22 نوفمبر 2026.":"سجل التحويلات المتاح لآخر سنة."):"") : "لا توجد بيانات لهذه الفترة.";
  return attribution;
}
let snapchatPixelKey = null;
let tiktokPixelKey = null;
addEventListener("message", event => {
  const frame = el("report").querySelector("iframe[data-integrated-snap],iframe[data-integrated-tik-tok]");
  const key = event.data?.snapPixelKey;
  if (!frame?.pixelKeys?.includes(key) || event.source !== frame.contentWindow) return;
  if (activeTab === "snapchat") snapchatPixelKey = key;
  if (activeTab === "tiktok") tiktokPixelKey = key;
});
async function renderPixelReceipts(source, version) {
  const panel = el("pixel-receipts");
  const heading = document.createElement("h2");
  heading.textContent = "أحداث البيكسل";
  const picker = document.createElement("select");
  picker.setAttribute("aria-label","فترة البيكسل الأصلية");
  const cards = document.createElement("div");
  cards.className = "cards";
  const note = document.createElement("small");
  note.textContent = "جارٍ التحميل…";
  panel.replaceChildren(heading,picker,cards,note);
  picker.hidden = true;
  panel.hidden = false;
  const result = await client.rpc("safwat_v2_pixel_receipts",{source_name:source});
  if (generation !== version || activeTab !== source) return;
  if (result.error || !Array.isArray(result.data) || !result.data.length) {
    note.textContent = result.error ? "تعذّر قراءة البيكسل." : "لا توجد لقطات متحققة.";
    return;
  }
  const snapshots = Object.groupBy(result.data,row=>[row.pixel_id,row.period_from,row.period_through,row.report_timezone].join("|"));
  const names = {Pageview:"مشاهدات الصفحة", PAGE_VIEW:"مشاهدات الصفحة", Contact:"تواصل", PhoneClick:"هاتف", WhatsAppClick:"واتساب",
    CUSTOM_EVENT_1:"هاتف",CUSTOM_EVENT_2:"واتساب"};
  const icons = {PhoneClick:"phone_button_click",WhatsAppClick:"whatsapp_button_click",CUSTOM_EVENT_1:"phone_button_click",CUSTOM_EVENT_2:"whatsapp_button_click"};
  const uniqueRows = rows => source==="snapchat" ?
    [...new Map(rows.map(row=>[JSON.stringify([row.event_name,row.received_count]),row])).values()] : rows;
  for (const [key,rows] of Object.entries(snapshots)) {
    const {period_from,period_through}=rows[0];
    picker.add(new Option(period_from+" – "+period_through,key));
  }
  picker.hidden = false;
  picker.onchange = () => {
    const rows = snapshots[picker.value];
    cards.replaceChildren(...uniqueRows(rows).map(row=>measurementCard(icons[row.event_name] || "website_page_view",
      names[row.event_name] || row.event_name,row.received_count)));
    note.textContent = "لقطة المصدر · " + rows[0].report_timezone + " · " + date.format(new Date(rows[0].captured_at));
  };
  picker.onchange();
  return Object.entries(snapshots).map(([key,rows])=>({
    key,
    provenance:[rows[0].evidence_ref,rows[0].report_timezone,date.format(new Date(rows[0].captured_at))].filter(Boolean).join(" · "),
    label:rows[0].period_from+" – "+rows[0].period_through,
    periodFrom:rows[0].period_from,
    periodThrough:rows[0].period_through,
    contactRows:source==="snapchat"?rows.filter(row=>["CUSTOM_EVENT_1","CUSTOM_EVENT_2"].includes(row.event_name)):[],
    cards:uniqueRows(rows).map(row=>({label:names[row.event_name]||row.event_name,value:number.format(row.received_count),
      iconKey:icons[row.event_name] || "website_page_view", icon:metricIcons[icons[row.event_name] || "website_page_view"]}))
  }));
}
function canonicalSnapchatAttribution(rows,field) {
  const selected = new Map();
  for (const row of rows) {
    const value = row[field];
    if (!Number.isFinite(value) || value<0) continue;
    const key = JSON.stringify([row.day,row.campaign_id,row.account_id]);
    const mode = row.import_mode === "AUTOMATIC" ? 2 : row.import_mode === "MANUAL_IMPORT" ? 1 : 0;
    const retrieved = Date.parse(row.retrieved_at) || 0;
    const previous = selected.get(key);
    if (!previous || mode>previous.mode || mode===previous.mode && retrieved>previous.retrieved)
      selected.set(key,{value,mode,retrieved,conflict:false});
    else if (mode===previous.mode && retrieved===previous.retrieved && previous.value!==value)
      previous.conflict = true;
  }
  return [...selected.values()].filter(row=>!row.conflict).map(row=>row.value);
}
function snapchatContactSnapshots(rows,event,scope) {
  if (scope.campaign || scope.through<scope.from) return {selected:null,visible:[]};
  const distinct = new Map();
  for (const row of rows) {
    if (row.event_name!==event || !Number.isSafeInteger(row.received_count) || row.received_count<0 ||
        !row.pixel_id || !row.period_from || !row.period_through || row.period_through<row.period_from) continue;
    const code = JSON.stringify([row.pixel_id,row.event_name,row.period_from,row.period_through,row.report_timezone]);
    const entry = distinct.get(code);
    if (entry) entry.values.add(row.received_count);
    else distinct.set(code,{...row,values:new Set([row.received_count])});
  }
  const visible = [...distinct.values()].filter(r=>
    scope.all ? r.period_through>=scope.from && r.period_from<=scope.through :
      r.period_from===scope.from && r.period_through===scope.through);
  visible.sort((a,b)=>b.period_through.localeCompare(a.period_through)||a.period_from.localeCompare(b.period_from)||String(a.pixel_id).localeCompare(String(b.pixel_id)));
  const eligible = visible.filter(row=>row.values.size===1 && row.period_from>=scope.from && row.period_through<=scope.through);
  const newest = eligible[0];
  const ambiguous = newest && eligible.some(row=>row!==newest && row.period_from===newest.period_from && row.period_through===newest.period_through);
  return {selected:ambiguous?null:newest ?? null,visible};
}
function renderSnapchatPrimary(filters,rows,attributed,websiteCounts) {
  const [from,through] = advertisingReportDays("snapchat",filters);
  if (through<from) return;
  const scope = {from,through,all:filters.mode==="all",campaign:Boolean(filters.campaign)};
  const panel = document.createElement("section");
  panel.id = "snapchat-contact-primary";
  panel.setAttribute("aria-label","الهاتف وواتساب");
  const caption = document.createElement("p");
  caption.textContent = scope.campaign ? "نطاق الحملة: تحويلات منسوبة فقط. لا يُنسب إجمالي Pixel أو الموقع إلى حملة." :
    "مصادر قد تشمل التفاعل نفسه. الأعداد لا تُجمع، وليست مكالمات أو محادثات مكتملة.";
  panel.append(caption);
  const cards = document.createElement("div");
  cards.className = "cards";
  for (const [label,event,field,websiteKey] of [
    ["الهاتف","CUSTOM_EVENT_1","platform_phone_conversions","phone_button_click"],
    ["واتساب","CUSTOM_EVENT_2","platform_whatsapp_conversions","whatsapp_button_click"]
  ]) {
    const snapshots = snapchatContactSnapshots(rows,event,scope);
    const pixel = snapshots.selected;
    const ads = attributed?.[field] ?? null;
    const site = !scope.campaign && websiteCounts ? websiteCounts[websiteKey] ?? 0 : null;
    const source = pixel ? "Pixel" : ads!=null ? "تحويلات منسوبة للإعلان" : site!=null ? "نقرات الموقع" : "غير متاح";
    const card = measurementCard(websiteKey,label,pixel?.received_count ?? ads ?? site);
    card.dataset.primaryContact = event;
    card.dataset.websiteKey = websiteKey;
    card.dataset.contactSource = pixel ? "pixel" : ads!=null ? "ads" : "website";
    const sourceTag = document.createElement("small");
    sourceTag.textContent = pixel ? "Pixel · " + pixel.period_from + " – " + pixel.period_through : source;
    card.append(sourceTag);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "تفاصيل المصادر";
    details.append(summary);
    for (const [description,value] of [["تحويلات منسوبة للإعلان",ads],["نقرات الموقع المباشرة",site]]) {
      const line = document.createElement("p");
      if (description.startsWith("نقرات الموقع")) line.dataset.websiteContact = "";
      line.textContent = description + ": " + (value==null ? "غير متاح" : number.format(value));
      details.append(line);
    }
    for (const snapshot of snapshots.visible) {
      const line = document.createElement("p");
      const context = snapshot.period_from<scope.from || snapshot.period_through>scope.through ?
        " · تتجاوز بداية أو نهاية الفترة؛ لا إجمالي دقيق لأيام الفلتر" : "";
      const values = [...snapshot.values].map(value=>number.format(value)).join(" / ");
      line.textContent = "Pixel " + snapshot.period_from + " – " + snapshot.period_through + ": " + values +
        (snapshot.values.size>1 ? " · تعارض بين سجلات هذه اللقطة" : "") + context +
        (snapshot.report_timezone ? " · " + snapshot.report_timezone : "");
      details.append(line);
    }
    card.append(details);
    cards.append(card);
  }
  panel.append(cards);
  el("report").before(panel);
}
function updateSnapchatWebsiteContact(counts) {
  for (const card of document.querySelectorAll("#snapchat-contact-primary [data-website-key]")) {
    const value = counts ? contactFormat(card.dataset.websiteKey,counts[card.dataset.websiteKey] ?? 0) : "غير متاح";
    card.querySelector("[data-website-contact]").textContent = "نقرات الموقع المباشرة: " + value;
    if (card.dataset.contactSource==="website") {
      card.querySelector("b").textContent = value;
      card.querySelector("small").textContent = counts ? "نقرات الموقع" : "غير متاح";
    }
  }
}
async function renderCurrentReport(tab, version, filters) {
  const runs = await client.rpc("safwat_v2_sync_status");
  if (generation !== version || activeTab !== tab) return;
  if (!Array.isArray(runs.data)) {
    if (tab === "snapchat") {
      el("source").textContent = "تعذّر قراءة حالة مزامنة سناب شات.";
      el("report-read").textContent = "";
    }
    if (tab !== "google") return;
  }
  const matching = (Array.isArray(runs.data) ? runs.data : []).filter(run => run.source === tab);
  const latest = matching.filter(run => run.state === "OK").sort((a,b) => Date.parse(b.synced_at)-Date.parse(a.synced_at))[0];
  const [start,end] = advertisingReportDays(tab, filters);
  if (end < start) {
    el("source").textContent = "تبدأ فترة تقارير سناب شات في 22 نوفمبر 2026.";
    el("report-read").textContent = "";
    return;
  }
  const inventory = tab === "snapchat"
    ? client.rpc("safwat_v2_campaign_history",{source_name:tab,start_day:"2026-11-22",end_day:riyadhDay.format(new Date()),selected_campaign:null})
    : client.rpc("safwat_v2_campaign_history",{source_name:tab});
  const [result,campaignInventory] = await Promise.all([
    client.rpc("safwat_v2_campaign_history",{source_name:tab,start_day:tab!=="snapchat"&&filters.mode==="all"?null:start,end_day:end,selected_campaign:filters.campaign}),
    inventory
  ]);
  if (generation !== version || activeTab !== tab) return;
  if (Array.isArray(campaignInventory.data)) {
    const choices = new Map(campaignInventory.data.map(row=>[row.campaign_id,row.payload?.campaign || row.campaign_id]));
    const select = el("report-campaign");
    select.replaceChildren(new Option("كل الحملات",""),...Array.from(choices,([key,name])=>new Option(name,key)));
    select.value = filters.campaign ?? "";
  }
  if (result.error || !Array.isArray(result.data) || result.data.length > 5000) {
    el("source").textContent = "تعذّر قراءة التقرير أو تجاوز الحد. ضيّق الفترة.";
    el("report-read").textContent = "";
    return;
  }
  el("report-read").textContent = "آخر قراءة من Supabase " + date.format(new Date());
  if (!result.data.length) {
    el("source").textContent = "لا توجد تقارير إعلانية للفترة المختارة. قد يكون تقرير اليوم غير مكتمل.";
    if (tab === "snapchat" && latest?.coverage_through && latest.coverage_through < start)
      el("source").textContent += " آخر يوم متزامن: " + latest.coverage_through + ".";
    return;
  }
  if (tab === "snapchat") {
    const keys = new Set();
    const invalid = result.data.some(row=>{
      const key = JSON.stringify([row.day,row.campaign_id]);
      const time = Date.parse(row.day);
      if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10)!==row.day ||
          row.day<start || row.day>end || keys.has(key)) return true;
      keys.add(key);
      return false;
    });
    if (invalid) {
      el("source").textContent = "تعذّر عرض التقرير: تاريخ مصدر غير صالح أو سجل مكرر.";
      return;
    }
  }
  const coverage = {coverage_from:result.data[0].day, coverage_through:result.data.at(-1).day};
  const reportModel = normalizeVisualReport(tab, coverage, result.data);
  if (!reportModel) { el("source").textContent = "بيانات التقرير غير متجانسة ⸱ الأرشيف التاريخي أدناه"; return; }
  const panel = el("current-report");
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "التقرير اليومي";
  const list = document.createElement("div");
  list.className = "daily-list";
  const more = document.createElement("button");
  more.type = "button";
  more.textContent = "عرض المزيد";
  let visible = 0;
  function appendDailyRows() {
    for (const entry of result.data.slice(visible, visible + 8)) {
      const payload = entry.payload ?? {};
      const card = document.createElement("article");
      const day = document.createElement("time");
      day.dateTime = entry.day;
      day.dir = "ltr";
      day.textContent = entry.day;
      const title = document.createElement("h3");
      title.textContent = payload.campaign || "حملة";
      const stats = document.createElement("dl");
      const metrics = [["الإنفاق", payload.spend], ["الظهور", payload.impressions],
        ["النقرات", payload.clicks], ["السحب لأعلى", payload.swipe_ups], ["التحويلات", payload.conversions]];
      const attributed = [
        ["مشاهدات الهبوط المنسوبة للإعلان", payload.platform_landing_page_views],
        ["واتساب منسوب للإعلان", payload.platform_whatsapp_conversions],
        ["هاتف منسوب للإعلان", payload.platform_phone_conversions],
      ];
      for (const [name, value] of [...metrics, ...attributed]) {
        if (value == null && metrics.some(([label]) => label === name)) continue;
        const label = document.createElement("dt");
        label.textContent = name;
        const amount = document.createElement("dd");
        amount.dir = "ltr";
        amount.textContent = value == null ? "غير متاح" : contactFormat(name,value) + (name === "الإنفاق" ? " " + entry.currency : "");
        const stat = document.createElement("div");
        stat.append(label, amount);
        stats.append(stat);
      }
      const provenance = document.createElement("small");
      provenance.textContent = [payload.provider, entry.mode === "AUTOMATIC" ? "تلقائي" : "يدوي"].filter(Boolean).join(" · ");
      card.append(day, title, stats, provenance);
      list.append(card);
    }
    visible += 8;
    more.hidden = visible >= result.data.length;
  }
  more.onclick = appendDailyRows;
  appendDailyRows();
  details.append(summary, list, more);
  panel.replaceChildren(details);
  panel.hidden = false;

  const failure = matching.find(run => run.state !== "OK" && (!latest || Date.parse(run.synced_at) > Date.parse(latest.synced_at)));
  const reconciled = result.data.every(entry => entry.payload?.verification !== "SOURCE_EXPORT_UNRECONCILED");
  const previewLimited = result.data.some(entry => entry.payload?.coverage === "VISIBLE_ROWS_ONLY");
  const reportZones = new Set(result.data.map(entry => entry.timezone));
  const [reportZone] = reportZones;
  let zoneNote = " ⸱ المنطقة الزمنية للتقرير غير مؤكدة";
  if (reportZones.size === 1 && typeof reportZone === "string" && reportZone !== "UNVERIFIED") {
    try {
      new Intl.DateTimeFormat("en", {timeZone:reportZone});
      zoneNote = " ⸱ توقيت التقرير " + reportZone;
    } catch {}
  }
  const providers = [...new Set(result.data.map(entry => entry.payload?.provider)
    .filter(value => typeof value === "string" && value.trim()).map(value => value.trim()))];
  const providerNote = providers.length ? "المصدر: " + providers.join(" / ") + " ⸱ " : "";
  const sourceNote = providerNote + (previewLimited ? "التغطية حسب الصفوف المتاحة ⸱ لم تُطابق الأرقام مع منصة الإعلانات بعد ⸱ " :
    reconciled ? "" : "تغطية حسب بيانات المصدر المتاحة ⸱ المطابقة مع منصة الإعلانات غير مؤكدة ⸱ ");
  el("source").textContent = failure ? "تعذر آخر تحديث · يعرض آخر تقرير متاح" : "";
  el("report-meta").hidden = false;
  el("report-meta-text").textContent = sourceNote + (new Set(result.data.map(row => row.mode)).size > 1 ? "سجل يدوي وتلقائي بدون تكرار" : "استيراد تقارير") +
    " ⸱ " + coverage.coverage_from + " – " + coverage.coverage_through +
    (latest ? " ⸱ آخر استيراد ناجح " + date.format(new Date(latest.synced_at)) : "") +
    (failure ? " ⸱ تعذر التحديث الأخير في " + date.format(new Date(failure.synced_at)) : "") + zoneNote + " ⸱ المقاييس بعملة المصدر";
  return reportModel;
}

const chartColors = ["#e8bf77", "#64c5d5", "#ac9df1", "#76d5ac", "#e897ae", "#9fb3d8"];
const metricIcons = {
  landing_page_view:"M3 5h18v14H3z M3 9h18 M12 11v5 m-3-3 3 3 3-3",
  property_details_view:"M6 3h10l3 3v15H6z M9 10h7 M9 14h7 M9 17h5",
  website_page_view:"M3 4h18v16H3z M3 8h18 M7 16l4-4 3 3 3-4",
  property_page_view:"M3 11l9-7 9 7 M5 10v10h14V10 M10 20v-6h4v6",
  whatsapp_button_click:"M6 18l-3 2 1-4a8 8 0 1 1 4 3z M8 9c1 4 3 6 7 6",
  phone_button_click:"M6 3l4 4-2 3c1 3 3 5 6 6l3-2 4 4-2 3C10 22 2 14 3 5z",
  video_play:"M3 5h18v14H3z M10 9l5 3-5 3z"
};
function metricIcon(key) {
  const ns = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(ns,"svg");
  icon.setAttribute("viewBox","0 0 24 24");
  icon.dataset.metricIcon = key;
  icon.setAttribute("aria-hidden","true");
  const path = document.createElementNS(ns,"path");
  path.setAttribute("d",metricIcons[key]);
  icon.append(path);
  return icon;
}
const percent = new Intl.NumberFormat("ar-SA-u-nu-latn", {style:"percent", maximumFractionDigits:0});

function websiteChart(title, rows, description) {
  const panel = document.createElement("section");
  panel.className = "website-chart";
  const heading = document.createElement("h2");
  heading.textContent = title;
  const total = rows.reduce((sum, row) => sum + row.n, 0);
  const donut = document.createElement("div");
  donut.className = "website-donut";
  const center = document.createElement("b");
  center.textContent = number.format(total);
  donut.append(center);
  panel.append(heading);
  if (description) {
    const note = document.createElement("p");
    note.className = "chart-caption";
    note.textContent = description;
    panel.append(note);
  }
  panel.append(donut);
  if (!total) {
    const empty = document.createElement("p");
    empty.className = "chart-empty";
    empty.textContent = "لا توجد أحداث للفترة المحددة.";
    panel.append(empty);
    return panel;
  }
  const legend = document.createElement("ul");
  let end = 0;
  const segments = [];
  rows.forEach((row, index) => {
    const color = chartColors[index % chartColors.length];
    const start = end;
    end += row.n / total * 100;
    segments.push(color + " " + start + "% " + end + "%");
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = row.label ?? "غير محدد";
    label.style.setProperty("--segment", color);
    const value = document.createElement("b");
    value.textContent = number.format(row.n) + " · " + percent.format(row.n / total);
    item.append(label, value);
    legend.append(item);
  });
  donut.style.background = "conic-gradient(" + segments.join(",") + ")";
  panel.append(legend);
  return panel;
}

const dayLength = 86400000;
const riyadhDay = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Riyadh", year:"numeric",month:"2-digit",day:"2-digit"});
let websiteFilters = {mode:"7",includeTest:false,property:null,source:null};

function reportDays(period, now = new Date()) {
  const today = riyadhDay.format(now);
  const day = offset => riyadhDay.format(new Date(now.getTime() - offset * dayLength));
  if (period.mode === "7" || period.mode === "30") return [day(Number(period.mode)-1),today];
  if (period.mode === "all") return ["1900-01-01",today];
  if (period.mode === "range") return [period.start,period.end];
  if (period.mode === "month") {
    const month = period.start.slice(0,7);
    const end = new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
    return [month+"-01",end<today?end:today];
  }
  if (period.mode === "year") return [period.start.slice(0,4)+"-01-01",period.start.slice(0,4)===today.slice(0,4)?today:period.start.slice(0,4)+"-12-31"];
  const selected = period.mode === "today" ? today : period.start;
  return [selected,selected];
}
function advertisingReportDays(source, period, now = new Date()) {
  const [start, end] = reportDays(period, now);
  // Clamp selection only. Keep Snapchat/Windsor provider date labels untouched.
  return [source === "snapchat" && start < "2026-11-22" ? "2026-11-22" : start, end];
}
function dateBounds(period, now, maxDays = 32) {
  const [first,last] = reportDays(period,now);
  const start = new Date(first + "T00:00:00+03:00");
  const end = new Date(new Date(last + "T00:00:00+03:00").getTime() + dayLength);
  if (!(end > start && start <= now && end - start <= maxDays * dayLength)) return null;
  const through = end < now ? end : now;
  return through > start ? [start, through] : null;
}

function updateDateFields() {
  const mode = el("days").value;
  const custom = ["day","range","month","year"].includes(mode);
  el("date-start-label").hidden = !custom;
  el("date-start-text").textContent = mode === "day" ? "التاريخ" : "من تاريخ";
  el("date-end-label").hidden = mode !== "range";
  for (const [id, required] of [["date-start",custom],["date-end",mode === "range"]]) {
    const input = el(id);
    input.required = required;
    input.max = riyadhDay.format(new Date());
    if (!input.value) input.value = input.max;
  }
}
updateDateFields();
el("days").onchange = () => { updateDateFields(); if (["today","7","30","all"].includes(el("days").value)) el("filters").requestSubmit(); };

function websiteMeasurement([from, through], {includeTest, property, source, campaign, eventType}) {
  return client.rpc("safwat_v2_live", {
    from_time: from.toISOString(),
    through_time: through.toISOString(),
    include_test: includeTest,
    property_filter: property,
    source_filter: source,
    ...(campaign ? {campaign_filter: campaign} : {}),
    ...(eventType ? {event_filter: eventType} : {})
  });
}

function measurementCard(key, label, value) {
  const card = document.createElement("article");
  card.className = key === "website_page_view" ? "card primary" : "card";
  const name = document.createElement("span");
  name.textContent = label;
  const count = document.createElement("b");
  count.textContent = value == null ? "غير متاح" : contactFormat(key,value);
  card.append(metricIcon(key), count, name);
  return card;
}

const platformMetrics = ["website_page_view", "landing_page_view", "whatsapp_button_click", "phone_button_click"];
function readMetricGroup(id, statusId) {
  const parent = el(id);
  const status = el(statusId);
  return {
    cards:[...parent.querySelectorAll(".card")].map(card=>({
      label:card.querySelector("span").textContent,
      value:card.querySelector("b").textContent,
      iconKey:card.querySelector("svg").dataset.metricIcon,
      icon:card.querySelector("svg path").getAttribute("d")
    })),
    status:(statusId === id ? status.querySelector("p")?.textContent : status.textContent) || ""
  };
}

function clearPlatformSite() {
  platformSiteRequest++;
  el("platform-site").hidden = true;
  el("platform-site-counts").replaceChildren();
  el("platform-site-status").textContent = "جارٍ التحميل…";
}

async function refreshPlatformSite(filters = reportFilters) {
  const source = activeTab;
  if (!archive || role !== "OWNER_ADMIN" || !["google", "snapchat", "tiktok"].includes(source)) return;
  const version = generation;
  const request = ++platformSiteRequest;
  const integrated = ["snapchat","google","tiktok"].includes(source) && el("report").querySelector("iframe");
  el("platform-site").hidden = Boolean(integrated);
  const now = new Date();
  const snapDays = source === "snapchat" ? advertisingReportDays(source,filters,now) : null;
  const bounds = dateBounds(snapDays ? {mode:"range",start:snapDays[0],end:snapDays[1]} : filters, now);
  if (filters.campaign || !bounds) {
    el("platform-site-status").textContent = filters.campaign ? "قياس الموقع غير متاح بمعرّف الحملة الإعلانية." : "اختر فترة حتى 32 يومًا لقياس الموقع.";
    el("platform-site-counts").replaceChildren();
    return;
  }
  const result = await websiteMeasurement(bounds,
    {includeTest:false, property:null, source}).then(result => result, () => null);
  if (version !== generation || request !== platformSiteRequest || activeTab !== source) return;
  const counts = result?.data?.counts;
  const valid = counts && typeof counts === "object" && !Array.isArray(counts) &&
    platformMetrics.every(key => counts[key] == null ||
    Number.isSafeInteger(counts[key]) && counts[key] >= 0);
  const values = el("platform-site-counts");
  if (result?.error || !valid) {
    values.replaceChildren();
    el("platform-site-status").textContent = "تعذّر قراءة أحداث الموقع.";
    if (source==="snapchat") updateSnapchatWebsiteContact(null);
    return;
  }
  el("platform-site-status").textContent = riyadhDay.format(bounds[0]) + " – " + riyadhDay.format(new Date(bounds[1].getTime()-1)) + " · آخر قراءة " + date.format(new Date(result.data.server_time));
  values.replaceChildren(...platformMetrics.map(key => measurementCard(key, metrics[key], counts[key] ?? 0)));
  if (integrated) integrated.contentWindow.postMessage({[{google:"googleSite",tiktok:"tiktokSite",snapchat:"snapSite"}[source]]:readMetricGroup("platform-site-counts","platform-site-status")},"*");
  if (source==="snapchat") updateSnapchatWebsiteContact(counts);
  return counts;
}

// Read non-overlapping Riyadh windows within the RPC's 32-day contract.
async function readWebsiteRange(bounds, filters, isCurrent) {
  const [start, through] = bounds.map(value => value.getTime());
  if (!(through > start)) throw new Error("Invalid reporting period");
  async function read(from, to) {
    const {data, error} = await websiteMeasurement([new Date(from), new Date(to)], filters);
    if (error || !data?.counts || !Array.isArray(data.stream)) throw new Error("Reporting read failed");
    return data;
  }
  const probe = await read(Math.max(start, through - 32 * dayLength), through);
  if (!isCurrent()) return null;
  const firstSeen = Date.parse(probe.first_seen);
  const earliest = Math.max(start, Number.isFinite(firstSeen) ? firstSeen : start);
  let cursor = through - 32 * dayLength;
  if (start < cursor && !Number.isFinite(firstSeen)) {
    if (probe.first_seen === null) return probe;
    throw new Error("Missing history boundary");
  }
  const chunks = [probe];
  while (cursor > earliest) {
    const from = Math.max(earliest, cursor - 32 * dayLength);
    chunks.push(await read(from, cursor));
    if (!isCurrent()) return null;
    cursor = from;
  }
  const combine = (rows, keyFor) => {
    const buckets = new Map();
    for (const row of rows) {
      const key = keyFor(row);
      const previous = buckets.get(key);
      buckets.set(key, {...row, n:row.n + (previous?.n ?? 0)});
    }
    return [...buckets.values()];
  };
  const rows = key => chunks.flatMap(chunk => chunk[key] ?? []);
  const option = key => [...new Set(chunks.flatMap(chunk => chunk.options?.[key] ?? []))].sort();
  const counts = combine(chunks.flatMap(chunk => Object.entries(chunk.counts)
    .map(([label,n]) => ({label,n}))), row => row.label);
  return {...probe,
    counts:Object.fromEntries(counts.map(row => [row.label,row.n])),
    days:combine(rows("days"), row => JSON.stringify([row.label,row.event_type])).sort((a,b) => a.label.localeCompare(b.label)),
    hours:combine(rows("hours"), row => row.hour).sort((a,b) => a.hour-b.hour),
    properties:combine(rows("properties"), row => row.label).sort((a,b) => b.n-a.n),
    sources:combine(rows("sources"), row => row.label).sort((a,b) => b.n-a.n),
    options:{properties:option("properties"),campaigns:option("campaigns")},
    limited:chunks.some(chunk => chunk.properties?.length === 50 ||
      chunk.options?.properties?.length === 100 || chunk.options?.campaigns?.length === 100),
    stream:rows("stream").sort((a,b) => Date.parse(b.event_timestamp)-Date.parse(a.event_timestamp) ||
      String(b.event_id).localeCompare(String(a.event_id))).slice(0,25)
  };
}

async function refreshLive() {
  if (role !== "OWNER_ADMIN" || activeTab !== "website") return;
  const version = generation;
  const request = ++liveRequest;
  const now = new Date();
  const filters = websiteFilters;
  const bounds = dateBounds(filters, now, Infinity);
  const isCurrent = () => version === generation && request === liveRequest && activeTab === "website";
  const data = bounds && await readWebsiteRange(bounds, filters, isCurrent).catch(() => null);
  if (!isCurrent()) return;
  if (!data) {
    for (const id of ["counts", "breakdown", "events", "landing-pages"]) el(id).replaceChildren();
    el("freshness").textContent = "تعذّر قراءة الفترة. اضغط تحديث البيانات للمحاولة مرة أخرى.";
    clearWebsiteHistory();
    renderWebsiteHistory([], "تعذّر تحديث آخر الأحداث.");
    return;
  }
  options("property", [...new Set([...(data.options?.properties ?? []), ...(filters.property ? [filters.property] : [])])]);
  options("website-campaign", [...new Set([...(data.options?.campaigns ?? []), ...(filters.campaign ? [filters.campaign] : [])])]);
  for (const item of el("property").options) if (item.value) item.textContent = propertyName(item.value);

  el("freshness").textContent = (SAFWAT_CONFIG.staging ? (filters.includeTest ? "بيئة الاختبار · تشمل أحداث الاختبار" : "بيئة الاختبار · تُستبعد أحداث الاختبار") : filters.includeTest ? "بيانات الاختبار" : "بيانات الإنتاج") + (subscribed ? " ⸱ تحديث مباشر" : " ⸱ تحديث دوري كل 30 ثانية") + " ⸱ آخر قراءة " + date.format(new Date(data.server_time));
  const [startDay,endDay] = reportDays(filters, now);
  const coverage = Number.isFinite(Date.parse(data.first_seen)) ? riyadhDay.format(new Date(data.first_seen)) : null;
  el("freshness").textContent += " · " + (filters.mode === "all" ? (coverage || "كل السجل") : startDay) +
    " – " + endDay + " · توقيت الرياض" +
    (coverage && filters.mode !== "all" && startDay < coverage ? " · السجل يبدأ " + coverage : "") +
    (data.limited ? " · بعض خيارات العقارات أو الحملات جزئية" : "");
  el("counts").replaceChildren(...Object.entries(metrics).map(([key, label]) =>
    measurementCard(key, label, data.counts[key] ?? 0)));
  const viewDays = data.days.filter(row => row.event_type === "website_page_view");
  el("breakdown").replaceChildren(
    websiteChart("مشاهدات الموقع يوميًا", viewDays),
    websiteChart("أوقات مشاهدة الموقع", data.hours.map(row=>({label:hourLabel(row.hour),n:row.n})),
      "إجمالي المشاهدات في كل ساعة من اليوم خلال الفترة المختارة، بتوقيت الرياض."),
    websiteChart("نشاط صفحات العقارات", data.properties.map(row=>({...row,label:propertyName(row.label)})),
      data.limited ? "قد لا تشمل القائمة كل العقارات." : undefined),
    websiteChart("مصادر الهبوط", data.sources.map(row=>({...row,label:sourceNames[row.label] ?? row.label})))
  );
  renderLandingPages(data.stream);
  websiteHistory = {bounds, filters, stream:data.stream};
  void refreshWebsiteHistory();
}

const sourceNames = {google:"جوجل",snapchat:"سناب شات",tiktok:"تيك توك",direct:"مباشر",other:"أخرى"};
for (const id of ["traffic","event-source"]) {
  for (const [key, name] of Object.entries(sourceNames)) el(id).add(new Option(name,key));
}
const hourLabel = (hour) => {
  const start = Number(hour);
  const label = value => String(value % 12 || 12) + (value < 12 ? " ص" : " م");
  return label(start) + " – " + label((start + 1) % 24);
};
const pageNames = {"/":"الرئيسية","/works":"أعمالنا","/apartments":"الشقق","/buildings":"العمائر",
  "/properties":"العقارات","/properties/king-fahd-building":"عمارة حي الملك فهد",
  "/properties/mb-246":"شقق حي السلام","/villas/ranouna-200":"فيلا الرانوناء",
  "/properties/mb-254":"دور العزيزية",
  "/tours":"الجولات","/about":"عن صفوة الإنجاز","/contact":"التواصل","/privacy":"الخصوصية"};
const eventNames = {
  landing_page_view:"هبوط", website_page_view:"مشاهدة صفحة", property_page_view:"مشاهدة عقار",
  property_detail_view:"عرض تفاصيل العقار", property_details_view:"عرض تفاصيل العقار",
  whatsapp_button_click:"نقرة واتساب", phone_button_click:"نقرة اتصال", other_contact_click:"نقرة تواصل",
  video_play:"تشغيل فيديو"
};
const eventName = (type) => eventNames[type] ?? metrics[type] ?? "حدث موقع";
function normalizedPagePath(path) {
  return (path ?? "").split(/[?#]/)[0].replace(/^\/safwat-property-site(?=\/|$)/, "").replace(/\/+$/, "") || "/";
}
const pageName = (path) => path ? (pageNames[normalizedPagePath(path)] ?? "صفحة أخرى") : "غير محددة";

function propertyName(value) {
  if (!value) return "عقار غير محدد";
  const path = normalizedPagePath(value);
  if (pageNames[path]) return pageNames[path];
  const key = path.replace(/^\//,"").replaceAll("_","-");
  const match = Object.keys(pageNames).find(candidate => candidate.endsWith("/" + key));
  return match ? pageNames[match] : /[\u0600-\u06ff]/.test(value) ? value : "عقار آخر";
}

function groupEvents(events, key) {
  const groups = new Map();
  for (const event of events) {
    const value = key(event);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(event);
  }
  return groups;
}

function renderLandingPages(stream) {
  const panel = el("landing-pages");
  const title = document.createElement("h2");
  title.textContent = "صفحات الهبوط";
  const note = document.createElement("p");
  note.className = "chart-empty";
  note.textContent = "الصفحات التي بدأ منها الزوار ضمن آخر الأحداث المسجّلة.";
  panel.replaceChildren(title, note);
  const groups = groupEvents(stream.filter(event=>event.landing_path), event=>normalizedPagePath(event.landing_path));
  if (!groups.size) {
    const empty = document.createElement("p");
    empty.textContent = "لا توجد صفحات هبوط في السجل المعروض.";
    panel.append(empty);
    return;
  }
  for (const [path, events] of groups) {
    const detail = document.createElement("details");
    const label = document.createElement("summary");
    const visits = events.filter(event=>event.event_type==="landing_page_view").length;
    const name = document.createElement("strong");
    name.textContent = pageName(path);
    const badge = document.createElement("span");
    badge.className = "landing-count";
    badge.textContent = "مرات الهبوط: " + number.format(visits);
    label.append(name,badge);
    const counts = groupEvents(events, event=>event.event_type);
    const list = document.createElement("ul");
    for (const [type, rows] of counts) {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = eventName(type);
      const count = document.createElement("b");
      count.textContent = number.format(rows.length);
      item.append(name,count);
      list.append(item);
    }
    detail.append(label, list);
    panel.append(detail);
  }
}

function clearWebsiteHistory() {
  historyRequest++;
  websiteHistory = null;
  historyStream = [];
  el("events").replaceChildren();
  el("event-toggle").setAttribute("aria-expanded", "false");
  el("event-toggle").hidden = true;
}

async function refreshWebsiteHistory() {
  const context = websiteHistory;
  if (activeTab !== "website" || !["OWNER_ADMIN", "EXISTING_ADMIN"].includes(role) ||
      !context || context.filters !== websiteFilters || context !== websiteHistory) return;
  const version = generation;
  const request = ++historyRequest;
  const source = el("event-source").value;
  const eventType = el("event-type").value || null;
  const {bounds, filters, stream} = context;
  if (source && filters.source && source !== filters.source) {
    historyStream = [];
  } else if (!eventType && (!source || source === filters.source)) {
    historyStream = stream;
  } else {
    const result = await readWebsiteRange(bounds, {...filters, source:source || filters.source, eventType},
      () => version === generation && request === historyRequest && context === websiteHistory).catch(() => null);
    if (version !== generation || request !== historyRequest || activeTab !== "website" ||
        filters !== websiteFilters) return;
    if (!Array.isArray(result?.stream)) {
      historyStream = [];
      renderWebsiteHistory(historyStream, "تعذّر تحديث آخر الأحداث.");
      return;
    }
    historyStream = result.stream;
  }
  renderWebsiteHistory(historyStream);
}

for (const [key,label] of Object.entries(metrics)) el("event-type").add(new Option(label,key));
el("event-source").onchange = el("event-type").onchange = () => {
  el("event-toggle").setAttribute("aria-expanded", "false");
  renderWebsiteHistory([], "جارٍ تحميل آخر الأحداث…");
  void refreshWebsiteHistory();
};
el("event-toggle").onclick = () => {
  const toggle = el("event-toggle");
  toggle.setAttribute("aria-expanded", String(toggle.getAttribute("aria-expanded") !== "true"));
  renderWebsiteHistory(historyStream);
};

function renderWebsiteHistory(stream, emptyMessage = "لا توجد أحداث مطابقة للفترة والمصدر.") {
  const toggle = el("event-toggle");
  const expanded = toggle.getAttribute("aria-expanded") === "true";
  toggle.hidden = stream.length <= 5;
  toggle.textContent = expanded ? "عرض أقل" : "عرض أحدث الأحداث (" + number.format(stream.length) + ")";
  const rows = (expanded ? stream : stream.slice(0,5)).map(event => {
    const row = document.createElement("tr");
    row.className = "event-row";
    row.insertCell().textContent = pageName(event.page_path);
    row.insertCell().textContent = eventName(event.event_type);
    row.insertCell().textContent = sourceNames[event.campaign_source] ?? "غير محدد";
    const when = new Date(event.event_timestamp);
    const time = document.createElement("time");
    time.dateTime = when.toISOString();
    time.textContent = date.format(when);
    row.insertCell().append(time);
    return row;
  });
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = emptyMessage;
    rows.push(row);
  }
  el("events").replaceChildren(...rows);
}

for (const button of document.querySelectorAll("[data-tab]")) button.onclick = () => selectTab(button.dataset.tab);
el("filters").onsubmit = event => {
  event.preventDefault();
  const period = {mode:el("days").value,start:el("date-start").value,end:el("date-end").value};
  const [start,end] = reportDays(period);
  const invalid = !start || !end || start>end || end>riyadhDay.format(new Date());
  el("date-error").hidden = !invalid;
  if (invalid) {
    el("date-error").textContent = "اختر تاريخ بداية ونهاية صحيحين.";
    if (activeTab === "snapchat") {
      snapchatInvalidSelection = true;
      void selectTab(activeTab);
    }
    return;
  }
  if (activeTab === "snapchat") snapchatInvalidSelection = false;
  reportFilters = period;
  void selectTab(activeTab);
};
el("report-campaign").onchange = () => {
  campaignSelections[activeTab] = el("report-campaign").value;
  el("filters").requestSubmit();
};
for (const id of ["property","traffic","testing","website-campaign"]) el(id).onchange = () => el("filters").requestSubmit();
// A newly received event can enter the time window after its Realtime notification.
setInterval(() => {
  if (document.hidden || (activeTab === "snapchat" && snapchatInvalidSelection)) return;
  if (activeTab === "website") void refreshLive();
  else void refreshPlatformSite({...reportFilters,campaign:campaignSelections[activeTab]});
}, 30000);



el("viewer-access").onsubmit = (event) => {
  event.preventDefault();
  if (role !== "OWNER_ADMIN") return;
  formAction(event.submitter, async () => {
    const { data, error } = await client.rpc("safwat_v2_set_viewer", {
      target_email: el("viewer-email").value.trim(),
      allow_access: event.submitter.name === "grant"
    });
    status(error ? "تعذر تعديل الصلاحية." : data ? "تم تحديث صلاحية القراءة." : "يلزم حساب مشاهد مؤكد.");
  });
};
