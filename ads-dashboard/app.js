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
let activeTab = "tiktok";
let generation = 0;
let liveRequest = 0;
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
    filter: "test_event_flag=eq." + (el("testing").value === "yes")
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
  generation++;
  archive = null;
  currentUser = null;
  el("report").replaceChildren();
  el("current-report").replaceChildren();
  el("current-report").hidden = true;
  for (const id of ["counts", "breakdown", "events"]) el(id).replaceChildren();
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
  if (error || !data) {
    currentUser = null;
    status(error?.code === "42501" ? "هذا الحساب غير مخوّل بالوصول إلى التقارير." : "تعذر تحميل التقارير. سجّل الخروج وحاول مجددًا.");
    return;
  }
  const access = await client.rpc("safwat_v2_access_role");
  if (version !== generation) return;
  const noRoleRpc = ["PGRST202", "42883"].includes(access.error?.code);
  role = noRoleRpc ? "EXISTING_ADMIN" : access.data;
  if (!["OWNER_ADMIN", "DASHBOARD_VIEWER", "EXISTING_ADMIN"].includes(role)) {
    status("تعذر التحقق من صلاحية الحساب.");
    return;
  }
  el("access").hidden = role !== "OWNER_ADMIN";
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

async function selectTab(tab) {
  activeTab = tab;
  const version = generation;
  for (const button of document.querySelectorAll("[data-tab]")) {
    button.setAttribute("aria-current", String(button.dataset.tab === tab));
  }
  el("report").replaceChildren();
  el("current-report").replaceChildren();
  el("current-report").hidden = true;
  el("website").hidden = tab !== "website";
  el("source").textContent = tab === "website" ? "" : "أرشيف التقارير ⸱ الربط المباشر غير متصل (NOT_CONNECTED)";
  if (tab === "website") { startRealtime(); return refreshLive(); }
  if (role === "OWNER_ADMIN") void renderCurrentReport(tab, version);
  stopRealtime();
  try {
    assets ??= Promise.all([
      asset("legacy-view.css", "text"),
      asset("legacy-view.js", "text"),
      asset("brand.jpeg", "blob").then((blob) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }))
    ]);
    const [css, js, brand] = await assets;
    if (generation !== version || activeTab !== tab || !archive) return;
    const data = JSON.stringify({ ...archive, brand }).replaceAll("<", "\\u003c");
    const frame = document.createElement("iframe");
    frame.title = "التقرير التاريخي";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:"><style>' + css + '</style><body data-platform="' + tab + '"><header id="top" hidden></header><main id="dashboard"></main><script type="application/json" id="dataset">' + data + '</script><script>' + js + '</script></body></html>';
    el("report").append(frame);
  } catch {
    assets = null;
    if (generation === version && activeTab === tab) el("source").textContent = "تعذر عرض التقرير.";
  }
}

const number = new Intl.NumberFormat("ar-SA");
const date = new Intl.DateTimeFormat("ar-SA", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Riyadh" });
const metrics = {
  website_page_view: "مشاهدات الموقع",
  property_page_view: "مشاهدات العقارات",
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

async function renderCurrentReport(tab, version) {
  const runs = await client.rpc("safwat_v2_sync_status");
  if (generation !== version || activeTab !== tab || !Array.isArray(runs.data)) return;
  const matching = runs.data.filter(run => run.source === tab);
  const latest = matching.filter(run => run.state === "OK").sort((a,b) => Date.parse(b.synced_at)-Date.parse(a.synced_at))[0];
  if (!latest) return;
  const result = await client.rpc("safwat_v2_ads", {
    source_name:tab, start_day:latest.coverage_from, end_day:latest.coverage_through,
    selected_mode:latest.mode, selected_level:"campaign"
  });
  if (generation !== version || activeTab !== tab) return;
  if (result.error || !Array.isArray(result.data) || !result.data.length || result.data.length > 5000) {
    el("source").textContent = "تعذر قراءة تقرير المزامنة ⸱ الأرشيف التاريخي أدناه";
    return;
  }
  const table = document.createElement("table");
  const heading = table.createTHead().insertRow();
  for (const name of ["التاريخ","الحملة","المعرّف","العملة","الإنفاق","الظهور","النقرات","السحب لأعلى","التحويلات"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = name;
    heading.append(cell);
  }
  const body = table.createTBody();
  for (const entry of result.data) {
    const payload = entry.payload ?? {};
    const row = body.insertRow();
    for (const value of [entry.day,payload.campaign,entry.campaign_id,entry.currency,payload.spend,payload.impressions,payload.clicks,payload.swipe_ups,payload.conversions]) {
      row.insertCell().textContent = value ?? "—";
    }
  }
  const panel = el("current-report");
  panel.classList.add("scroll");
  panel.replaceChildren(table);
  panel.hidden = false;
  const failure = matching.find(run => run.mode === latest.mode && run.state !== "OK" && Date.parse(run.synced_at) > Date.parse(latest.synced_at));
  const reconciled = result.data.every(entry => entry.payload?.verification !== "SOURCE_EXPORT_UNRECONCILED");
  el("source").textContent = (reconciled ? "" : "تصدير Windsor.ai ⸱ تغطية محدودة بالفترة المعروضة ⸱ المطابقة والمنطقة الزمنية غير مؤكّدتين ⸱ ") + (latest.mode === "AUTOMATIC" ? "مزامنة تلقائية" : "استيراد تقارير") +
    " ⸱ " + latest.coverage_from + " – " + latest.coverage_through +
    " ⸱ آخر تحديث " + date.format(new Date(latest.synced_at)) +
    (failure ? " ⸱ تعذر التحديث الأخير" : "") + " ⸱ الأرشيف التاريخي منفصل أدناه";
}

async function refreshLive() {
  if (!archive || activeTab !== "website") return;
  const version = generation;
  const request = ++liveRequest;
  const now = new Date();
  const { data, error } = await client.rpc("safwat_v2_live", {
    from_time: new Date(now.getTime() - Number(el("days").value) * 86400000).toISOString(),
    through_time: now.toISOString(),
    include_test: el("testing").value === "yes",
    property_filter: el("property").value || null,
    source_filter: el("traffic").value || null
  });
  if (version !== generation || request !== liveRequest || activeTab !== "website") return;
  if (error || !data) {
    for (const id of ["counts", "breakdown", "events"]) el(id).replaceChildren();
    el("freshness").textContent = "تعذر تحديث قياس الموقع.";
    return;
  }
  options("property", data.options.properties);
  if (!el("traffic").value) options("traffic", [...new Set(data.sources.map((item) => item.label).filter(Boolean))]);
  el("freshness").textContent = (el("testing").value === "yes" ? "بيانات الاختبار" : "بيانات الإنتاج") + (subscribed ? " ⸱ تحديث مباشر" : " ⸱ تحديث دوري كل 30 ثانية") + " ⸱ آخر قراءة " + date.format(new Date(data.server_time));
  el("counts").replaceChildren(...Object.entries({ ...Object.fromEntries(Object.keys(metrics).map((key) => [key, 0])), ...data.counts }).map(([key, count]) => {
    const card = document.createElement("p");
    card.textContent = (metrics[key] ?? key) + " · " + number.format(count);
    return card;
  }));
  const breakdowns = [
    ["التوزيع اليومي", data.days.map((row) => row.label + " · " + (metrics[row.event_type] ?? row.event_type) + " · " + number.format(row.n))],
    ["مشاهدات الموقع بالساعة", data.hours.map((row) => row.hour + ":00 · " + number.format(row.n))],
    ["العقارات", data.properties.map((row) => row.label + " · " + number.format(row.n))],
    ["مصادر الزيارات", data.sources.map((row) => (row.label ?? "غير محدد") + " · " + number.format(row.n))]
  ];
  el("breakdown").replaceChildren(...breakdowns.map(([label, rows]) => {
    const section = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = label;
    const list = document.createElement("ul");
    for (const row of rows) {
      const item = document.createElement("li");
      item.textContent = row;
      list.append(item);
    }
    section.append(title, list);
    return section;
  }));
  el("events").replaceChildren(...data.stream.map((event) => {
    const row = document.createElement("tr");
    for (const value of [date.format(new Date(event.event_timestamp)), metrics[event.event_type] ?? event.event_type, event.page_path, event.acquisition ?? event.campaign_source, event.site_origin, event.landing_path, event.previous_path, event.session_id?.slice(0, 8)]) {
      row.insertCell().textContent = value ?? "—";
    }
    return row;
  }));
}

for (const button of document.querySelectorAll("[data-tab]")) button.onclick = () => selectTab(button.dataset.tab);
el("filters").onsubmit = (event) => { event.preventDefault(); stopRealtime(); startRealtime(); refreshLive(); };
setInterval(() => { if (!document.hidden && !subscribed) refreshLive(); }, 30000);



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
