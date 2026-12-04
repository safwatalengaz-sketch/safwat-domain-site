import {mediaFiles} from "/cms01/render.mjs";

const status = document.getElementById("status");
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {
  auth: {storage: {
    getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
    setItem(key, value) { (localStorage.getItem(key) === null ? sessionStorage : localStorage).setItem(key, value); },
    removeItem(key) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
  }}
});

client.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") location.replace("/ads-dashboard/properties/");
});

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
  const [record] = data;
  const bucket = client.storage.from("safwat-property-media");
  const media = Object.fromEntries(await Promise.all(mediaFiles(record).map(async path => {
    const {data, error} = await bucket.createSignedUrl(path, 300);
    if (error || !data?.signedUrl) throw new Error("Unavailable media");
    return [path, data.signedUrl];
  })));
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
  status.textContent = "تعذر فتح المعاينة. أعد تحميل الصفحة أو ارجع إلى إدارة العقارات.";
}

preview().catch(showError);
