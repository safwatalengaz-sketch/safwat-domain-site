import {mediaFiles} from "/cms01/render.mjs";

const status = document.getElementById("status");
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {
  auth: {storage: {
    getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
    setItem(key, value) { (localStorage.getItem(key) === null ? sessionStorage : localStorage).setItem(key, value); },
    removeItem(key) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
  }}
});

const privateUrls = new Set();
const previewSession = new AbortController();
let previewAccount;
let roleTimer;
function clearPrivateMedia() {
  previewSession.abort();
  clearInterval(roleTimer);
  for (const url of privateUrls) URL.revokeObjectURL(url);
  privateUrls.clear();
  delete window.safwatCmsPreview;
}
function leavePreview() {
  clearPrivateMedia();
  document.querySelectorAll("flutter-view").forEach(view => view.remove());
  location.replace("/ads-dashboard/properties/");
}
client.auth.onAuthStateChange((event,session) => {
  if (event === "SIGNED_OUT" || (previewAccount && session?.user?.id && previewAccount !== session.user.id)) leavePreview();
});
async function checkPreviewRole() {
  if (!previewAccount || document.hidden || previewSession.signal.aborted) return;
  const {data,error} = await client.rpc("safwat_v2_access_role");
  if ((!error && data !== "OWNER_ADMIN") || error?.code === "PGRST301") leavePreview();
}
window.addEventListener("pagehide", clearPrivateMedia, {once:true});
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
async function preview() {
  const slug = new URLSearchParams(location.search).get("property");
  if (!slug || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) {
    status.textContent = "اختر عقارًا محفوظًا لعرض المعاينة.";
    return;
  }
  const {data: {session}} = await client.auth.getSession();
  if (!session) {
    status.textContent = "سجّل الدخول إلى لوحة التحكم لفتح المعاينة.";
    return;
  }
  const {data: role, error: roleError} = await client.rpc("safwat_v2_access_role");
  if (roleError || role !== "OWNER_ADMIN") {
    status.textContent = "هذه المعاينة متاحة لمدير العقارات.";
    return;
  }
  const {data, error} = await client.from("safwat_property_listings").select("*").eq("slug", slug).limit(1);
  if (error || !data?.length) throw new Error("Unavailable property");
  previewAccount=session.user.id;
  const [record] = data;
  const bucket = client.storage.from("safwat-property-media");
  const media = Object.fromEntries(await Promise.all(mediaFiles(record).map(async path => {
    if (SAFWAT_CONFIG.privateMediaPath) {
      const endpoint = new URL(SAFWAT_CONFIG.privateMediaPath,location.origin);
      if (endpoint.origin !== location.origin) throw Error("Invalid private media origin");
      endpoint.searchParams.set("path",path);
      const response=await fetch(endpoint,{
        headers:{authorization:"Bearer "+session.access_token},
        cache:"no-store",redirect:"error",signal:previewSession.signal,
      });
      if (response.status===401 || response.status===403) leavePreview();
      if (!response.ok) throw Error("Unavailable private media");
      const blob=await response.blob();
      previewSession.signal.throwIfAborted();
      const url=URL.createObjectURL(blob);
      privateUrls.add(url);
      return [path,url];
    }
    const {data, error} = await bucket.createSignedUrl(path, 300);
    if (error || !data?.signedUrl) throw new Error("Unavailable media");
    return [path, data.signedUrl];
  })));
  previewSession.signal.throwIfAborted();
  if (SAFWAT_CONFIG.privateMediaPath) {
    window.addEventListener("focus", () => void checkPreviewRole().catch(() => {}));
    roleTimer=setInterval(() => void checkPreviewRole().catch(() => {}),15000);
  }
  window.safwatCmsPreview = JSON.stringify({record, media});
  document.title = record.title + " | معاينة صفوة الإنجاز";
  status.textContent = "معاينة خاصة · استُبعد القياس والتواصل";
  window.addEventListener("flutter-first-frame", () => {
    document.getElementById("preview-chrome").hidden = true;
    delete window.safwatCmsPreview;
  }, {once: true});
  const script = document.createElement("script");
  script.src = "/cms01-bootstrap.js";
  script.onerror = showError;
  document.head.append(script);
}

function showError() {
  clearPrivateMedia();
  status.textContent = "تعذر فتح المعاينة. أعد تحميل الصفحة أو ارجع إلى إدارة العقارات.";
}

preview().catch(showError);
