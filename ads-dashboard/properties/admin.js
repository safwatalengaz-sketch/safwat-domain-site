"use strict";

const get = id => document.getElementById(id);
const form = get("listing");
const bucket = "safwat-property-media";
const table = "safwat_property_listings";
const fields = ["title","kind","location","price","area","reference","license","map_url","description","features","inquiry"];
const sizes = {cover:1,photos:30,videos:5};
const extensions = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","video/mp4":"mp4","video/webm":"webm"};
const storage = {
  getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem(key,value) {
    (localStorage.getItem(key) !== null ? localStorage : sessionStorage).setItem(key,value);
  },
  removeItem(key) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
};
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {auth:{storage}});
const listings = new Map();
const uploads = new WeakMap();
let current;
let draftSlug;
let busy = false;
const previewUrls = [];

function show(message) { get("status").textContent = message; }

function choose(slug) {
  current = listings.get(slug);
  draftSlug = current?.slug ?? crypto.randomUUID();
  form.reset();
  renderPreviews();
  for (const key of fields) if (current) form.elements.namedItem(key).value = current[key] ?? "";
  get("hide").hidden = !current?.published;
  get("draft").hidden = !!current?.published;
  get("publish").textContent = current?.published ? "حفظ التعديلات المنشورة" : "نشر العرض";
  get("media").replaceChildren();
  if (!current) return;
  get("media").textContent = `الغلاف: ${current.cover ? "موجود" : "غير مرفوع"}، الصور: ${current.photos.length}، الفيديوهات: ${current.videos.length}`;
  if (current.published) {
    const link = document.createElement("a");
    link.href = "../../properties/listings/?property=" + encodeURIComponent(current.slug);
    link.textContent = "فتح رابط العرض";
    get("media").append(" · ", link);
  }
}

function addListing(listing) {
  listings.set(listing.slug,listing);
  const select = get("existing");
  const existing = Array.from(select.options).find(option => option.value === listing.slug);
  const option = existing ?? new Option(listing.title, listing.slug);
  option.textContent = listing.title;
  get(listing.published ? "published-list" : "draft-list").append(option);
}

function renderPreviews() {
  const target = get("media-preview");
  target.replaceChildren();
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  for (const key of Object.keys(sizes)) {
    for (const file of Array.from(form.elements.namedItem(key).files).slice(0, sizes[key])) {
      const type = key === "videos" ? "video" : "img";
      if (!extensions[file.type] || !file.type.startsWith(type === "video" ? "video/" : "image/")) continue;
      const media = document.createElement(type);
      const url = URL.createObjectURL(file);
      previewUrls.push(url);
      media.src = url;
      if (type === "video") { media.controls = true; media.preload = "metadata"; media.playsInline = true; }
      else { media.alt = file.name; media.loading = "lazy"; }
      const figure = document.createElement("figure");
      const caption = document.createElement("figcaption");
      caption.textContent = key === "cover" ? "الغلاف · " + file.name : file.name;
      figure.append(media, caption);
      target.append(figure);
    }
  }
}
for (const key of Object.keys(sizes)) form.elements.namedItem(key).addEventListener("change", renderPreviews);

async function filesFor(key) {
  const files = Array.from(form.elements.namedItem(key).files);
  if (!files.length) return current?.[key] ?? (key === "cover" ? "" : []);
  if (files.length > sizes[key]) throw new Error("عدد الملفات المختارة يتجاوز الحد المسموح.");
  const paths = [];
  for (const file of files) {
    const extension = extensions[file.type];
    const expected = key === "videos" ? "video/" : "image/";
    if (!extension || !file.type.startsWith(expected) || file.size === 0 || file.size > 52428800)
      throw new Error("راجع نوع الملف وحجمه. الحد الأقصى 50 ميغابايت.");
    if (!uploads.has(file)) {
      const path = draftSlug + "/" + crypto.randomUUID() + "." + extension;
      const {error} = await client.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
      if (error) throw new Error("تعذر رفع أحد الملفات. راجع الاتصال أو حجم الملف.");
      uploads.set(file,path);
    }
    paths.push(uploads.get(file));
  }
  return key === "cover" ? paths[0] : paths;
}

async function save(publish, hide = false) {
  if (busy) return;
  busy = true;
  const controls = [get("draft"),get("publish"),get("hide"),get("existing")];
  controls.forEach(control => { control.disabled = true; });
  try {
    const row = hide ? {...current} : Object.fromEntries(fields.map(key => [key,form.elements.namedItem(key).value.trim()]));
    if (!hide && (!row.title || !row.location)) throw new Error("العنوان والموقع مطلوبان.");
    if (row.map_url && !/^https:\/\//i.test(row.map_url)) throw new Error("استخدم رابط خريطة يبدأ بـ HTTPS.");
    const published = hide ? false : publish || !!current?.published;
    if (published && (!row.description || !row.license || !(current?.cover || form.elements.namedItem("cover").files.length)))
      throw new Error("أضف الوصف ورقم ترخيص الإعلان والغلاف قبل النشر.");
    show("جارٍ حفظ العرض…");
    if (!hide) for (const key of Object.keys(sizes)) row[key] = await filesFor(key);
    Object.assign(row,{slug:draftSlug,published,updated_at:new Date().toISOString()});
    const {data,error} = await client.from(table).upsert(row).select().single();
    if (error) throw new Error("تعذر حفظ العرض. تأكد من الصلاحية وحاول مجددًا.");
    addListing(data);
    get("existing").value = data.slug;
    choose(data.slug);
    show(hide ? "تم إخفاء العرض." : published ? "تم نشر العرض." : "تم حفظ المسودة.");
  } catch (error) { show(error.message); }
  finally {
    busy = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

get("existing").addEventListener("change",event => { choose(event.target.value); show(""); });
form.addEventListener("submit",event => { event.preventDefault(); void save(event.submitter?.value === "publish"); });
get("hide").addEventListener("click",() => { if (current?.published) void save(false,true); });

async function init() {
  const {data:{session}} = await client.auth.getSession();
  if (!session) { show("سجّل الدخول من لوحة التحكم ثم افتح إدارة العقارات."); return; }
  const {data:role,error:roleError} = await client.rpc("safwat_v2_access_role");
  if (roleError || role !== "OWNER_ADMIN") { show("إدارة العقارات متاحة للمدير."); return; }
  const {data,error} = await client.from(table).select("*").order("updated_at",{ascending:false});
  if (error) { show("تعذر تحميل العروض. حاول تحديث الصفحة."); return; }
  data.forEach(addListing);
  choose("");
  get("admin").hidden = false;
  show("");
}
client.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") { get("admin").hidden = true; show("انتهت جلسة الدخول."); }
});
init().catch(() => show("تعذر التحقق من الجلسة."));
