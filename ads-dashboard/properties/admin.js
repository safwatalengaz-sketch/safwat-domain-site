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
let dirty = false;
let mediaItems = {};
const previewUrls = [];
const mediaNames = {cover:"الغلاف",photos:"صورة",videos:"فيديو"};

function show(message) { get(get("admin").hidden ? "status" : "editor-status").textContent = message; }
function node(tag,text) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  return item;
}
function button(text,action) {
  const item = node("button",text);
  item.type = "button";
  item.onclick = action;
  return item;
}
function viewLink(listing) {
  const link = node("a","عرض على الموقع");
  link.className = "published-preview";
  link.href = "../../properties/listings/?property=" + encodeURIComponent(listing.slug);
  return link;
}

function choose(slug, focus = false) {
  if (focus && (busy || (dirty && !confirm("تجاهل التغييرات غير المحفوظة؟")))) return;
  current = listings.get(slug);
  draftSlug = current?.slug ?? crypto.randomUUID();
  dirty = false;
  form.reset();
  for (const key of fields) if (current) form.elements.namedItem(key).value = current[key] ?? "";
  get("hide").hidden = !current?.published;
  get("draft").hidden = !!current?.published;
  get("publish").textContent = current?.published ? "حفظ التعديلات المنشورة" : "نشر العرض";
  get("editor-title").textContent = current ? "تعديل · " + current.title : "عرض جديد";
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  mediaItems = {
    cover: current?.cover ? [{path:current.cover}] : [],
    photos: (current?.photos ?? []).map(path => ({path})),
    videos: (current?.videos ?? []).map(path => ({path}))
  };
  renderPreviews();
  if (focus) { show(""); get("editor-title").focus(); }
}

function renderListings() {
  const target = get("listing-list");
  const filter = get("listing-filter").value;
  const filtered = [...listings.values()].filter(item => filter === "all" || item.published === (filter === "published"));
  filtered.sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  if (!filtered.length) { target.replaceChildren(node("p","لا توجد عروض بهذه الحالة.")); return; }
  target.replaceChildren(...filtered.map(item => {
    const card = node("article");
    card.className = "listing-card";
    const actions = node("div");
    actions.className = "listing-actions";
    actions.append(button("تعديل", () => choose(item.slug,true)));
    if (item.published) actions.append(viewLink(item));
    card.append(node("h3",item.title), node("p",(item.published ? "منشور" : "مسودة") + " · " + item.location), actions);
    return card;
  }));
}

function renderPreviews() {
  const target = get("media-preview");
  target.replaceChildren();
  for (const key of Object.keys(sizes)) {
    for (const [index,item] of mediaItems[key].entries()) {
      const figure = node("figure");
      figure.dataset.removed = String(!!item.removed);
      const caption = node("figcaption",mediaNames[key] + " " + (index + 1) + (item.removed ? " · ستُزال عند الحفظ" : item.file ? " · " + item.file.name : ""));
      if (!item.removed) {
        const media = node(key === "videos" ? "video" : "img");
        if (key === "videos") { media.controls = true; media.preload = "metadata"; media.playsInline = true; }
        else { media.alt = caption.textContent; media.loading = "lazy"; }
        if (item.url) media.src = item.url;
        else {
          item.signed ??= client.storage.from(bucket).createSignedUrl(item.path,3600);
          item.signed.then(({data}) => { if (media.isConnected && data?.signedUrl) media.src = data.signedUrl; })
            .catch(() => {});
        }
        figure.append(media);
      }
      figure.append(caption);
      const actions = node("div");
      actions.className = "media-actions";
      actions.append(button(item.removed ? "استرجاع" : "إزالة", () => {
        if (busy) return;
        if (item.removed && key === "cover") mediaItems.cover.forEach(other => { other.removed = true; });
        if (item.removed && key !== "cover" && mediaItems[key].filter(part => !part.removed).length >= sizes[key]) {
          show("أزل ملفًا آخر قبل استرجاع هذا الملف."); return;
        }
        item.removed = !item.removed;
        dirty = true;
        renderPreviews();
      }));
      figure.append(actions);
      target.append(figure);
    }
  }
}

for (const key of Object.keys(sizes)) {
  const input = form.elements.namedItem(key);
  input.addEventListener("change", () => {
    const files = Array.from(input.files);
    input.value = "";
    if (!files.length || busy) return;
    const expected = key === "videos" ? "video/" : "image/";
    if (files.some(file => !extensions[file.type] || !file.type.startsWith(expected) || !file.size || file.size > 52428800)) {
      show("راجع نوع الملف وحجمه. الحد الأقصى 50 ميغابايت."); return;
    }
    const total = (key === "cover" ? 0 : mediaItems[key].filter(item => !item.removed).length) + files.length;
    if (total > sizes[key]) { show("عدد الملفات يتجاوز الحد المسموح."); return; }
    if (key === "cover") mediaItems.cover.forEach(item => { item.removed = true; });
    for (const file of files) {
      const url = URL.createObjectURL(file);
      previewUrls.push(url);
      mediaItems[key].push({file,url});
    }
    dirty = true;
    show("");
    renderPreviews();
  });
}

async function filesFor(key) {
  const paths = [];
  for (const item of mediaItems[key]) {
    if (item.removed) continue;
    if (item.path) { paths.push(item.path); continue; }
    const file = item.file;
    if (!uploads.has(file)) {
      const path = draftSlug + "/" + crypto.randomUUID() + "." + extensions[file.type];
      const {error} = await client.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
      if (error) throw new Error("تعذر رفع أحد الملفات. راجع الاتصال أو حجم الملف.");
      uploads.set(file,path);
    }
    paths.push(uploads.get(file));
  }
  return key === "cover" ? paths[0] ?? "" : paths;
}

async function save(publish, hide = false) {
  if (busy) return;
  busy = true;
  const controls = [get("draft"),get("publish"),get("hide"),...form.querySelectorAll("fieldset")];
  controls.forEach(control => { control.disabled = true; });
  try {
    const row = hide ? {...current} : Object.fromEntries(fields.map(key => [key,form.elements.namedItem(key).value.trim()]));
    if (!hide && (!row.title || !row.location)) throw new Error("العنوان والموقع مطلوبان.");
    if (row.map_url && !/^https:\/\//i.test(row.map_url)) throw new Error("استخدم رابط خريطة يبدأ بـ HTTPS.");
    const published = hide ? false : publish || !!current?.published;
    if (published && (!row.description || !row.license || !mediaItems.cover.some(item => !item.removed)))
      throw new Error("أضف الوصف ورقم ترخيص الإعلان والغلاف قبل النشر.");
    show("جارٍ حفظ العرض…");
    if (!hide) for (const key of Object.keys(sizes)) row[key] = await filesFor(key);
    Object.assign(row,{slug:draftSlug,published,updated_at:new Date().toISOString()});
    const mutation = client.from(table);
    const query = current
      ? mutation.update(row).eq("slug",current.slug).eq("updated_at",current.updated_at)
      : mutation.upsert(row,{onConflict:"slug"});
    const {data,error} = await query.select().maybeSingle();
    if (!error && !data) throw new Error("العرض اتعدل من جلسة أخرى. حدّث الصفحة قبل الحفظ.");
    if (error) throw new Error("تعذر حفظ العرض. تأكد من الصلاحية وحاول مجددًا.");
    listings.set(data.slug,data);
    renderListings();
    choose(data.slug);
    show(hide ? "تم إخفاء العرض." : published ? "تم نشر العرض." : "تم حفظ المسودة.");
  } catch (error) { show(error.message); }
  finally {
    busy = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

get("new-listing").onclick = () => choose("",true);
get("listing-filter").onchange = renderListings;
form.addEventListener("input",event => { if (event.target.type !== "file") dirty = true; });
window.addEventListener("beforeunload",event => { if (dirty || busy) { event.preventDefault(); event.returnValue = ""; } });
form.addEventListener("submit",event => { event.preventDefault(); void save(event.submitter?.value === "publish"); });
get("hide").addEventListener("click",() => { if (current?.published && (!dirty || confirm("إخفاء العرض وتجاهل التعديلات غير المحفوظة؟"))) void save(false,true); });

async function init() {
  const {data:{session}} = await client.auth.getSession();
  if (!session) { show("سجّل الدخول من لوحة التحكم ثم افتح إدارة العقارات."); return; }
  const {data:role,error:roleError} = await client.rpc("safwat_v2_access_role");
  if (roleError || role !== "OWNER_ADMIN") { show("إدارة العقارات متاحة للمدير."); return; }
  const {data,error} = await client.from(table).select("*").order("updated_at",{ascending:false});
  if (error) { show("تعذر تحميل العروض. حاول تحديث الصفحة."); return; }
  data.forEach(item => listings.set(item.slug,item));
  renderListings();
  choose("");
  get("status").textContent = "";
  get("admin").hidden = false;
  show("");
}
client.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") { get("admin").hidden = true; show("انتهت جلسة الدخول."); }
});
init().catch(() => show("تعذر التحقق من الجلسة."));
