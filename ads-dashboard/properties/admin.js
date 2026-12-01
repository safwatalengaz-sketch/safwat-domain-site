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
const pendingListingDeletes = new Map();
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
  const link = node("a","معاينة داخلية");
  link.className = "published-preview";
  link.href = "preview/?property=" + encodeURIComponent(listing.slug);
  return link;
}

function renderMarketingLink() {
  const panel = get("marketing-link");
  panel.replaceChildren();
  panel.hidden = !current;
  if (!current) return;
  const url = new URL("/properties/" + encodeURIComponent(current.slug) + "/", location.origin).href;
  const address = node("input");
  address.value = url;
  address.readOnly = true;
  address.dir = "ltr";
  address.setAttribute("aria-label", "رابط العقار العام");
  const copy = button("نسخ الرابط العام", async () => {
    try {
      await navigator.clipboard.writeText(url);
      show("تم نسخ الرابط العام.");
    } catch {
      address.focus();
      address.select();
      show("انسخ الرابط من الحقل المحدد.");
    }
  });
  panel.append(address, copy, viewLink(current));
  if (current.published) {
    const open = node("a","فتح الصفحة العامة");
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    const share = node("a","مشاركة على واتساب");
    share.href = "https://wa.me/?text=" + encodeURIComponent(current.title + "\n" + url);
    share.target = "_blank";
    share.rel = "noopener";
    panel.append(open, share);
  } else {
    panel.append(node("small","الرابط محجوز ويصبح متاحًا بعد نشر العرض."));
  }
}

function choose(slug, focus = false) {
  if (focus && Object.values(mediaItems).some(items => items.some(item => item.detached))) {
    show("أكمل حذف الملف المعلق قبل الانتقال إلى عرض آخر."); return;
  }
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
  renderMarketingLink();
  if (focus) { show(""); get("editor-title").focus(); }
}

function renderListings() {
  const target = get("listing-list");
  const filter = get("listing-filter").value;
  const pending = [...pendingListingDeletes.values()].map(task => button("إعادة محاولة حذف ملفات " + task.title, () => void deleteListing(task.slug)));
  const filtered = [...listings.values()].filter(item => filter === "all" || item.published === (filter === "published"));
  filtered.sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  if (!filtered.length) { target.replaceChildren(...pending,node("p","لا توجد عروض بهذه الحالة.")); return; }
  target.replaceChildren(...pending,...filtered.map(item => {
    const card = node("article");
    card.className = "listing-card";
    const actions = node("div");
    actions.className = "listing-actions";
    actions.append(button("تعديل", () => choose(item.slug,true)),button("حذف العرض", () => void deleteListing(item.slug)));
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
      figure.dataset.removed = String(!!item.removed || !!item.detached);
      const caption = node("figcaption",mediaNames[key] + " " + (index + 1) + (item.detached ? " · ينتظر الحذف من التخزين" : item.removed ? " · سيُستبدل عند الحفظ" : item.file ? " · " + item.file.name : ""));
      if (!item.removed && !item.detached) {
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
      if (key !== "cover" && !item.detached && !item.removed) {
        for (const [offset, label] of [[-1, "قدّم"], [1, "أخّر"]]) {
          const next = mediaItems[key][index + offset];
          if (!next || next.detached || next.removed) continue;
          actions.append(button(label, () => {
            if (busy) return;
            const items = mediaItems[key];
            [items[index], items[index + offset]] = [items[index + offset], items[index]];
            dirty = true;
            renderPreviews();
          }));
        }
      }
      actions.append(button(item.detached ? "إعادة محاولة الحذف" : "حذف", () => void deleteMedia(key,item)));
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

async function removeStoredFile(path) {
  const store = client.storage.from(bucket);
  const {data,error} = await store.remove([path]);
  if (error) throw new Error("تعذر حذف الملف من التخزين. أعد محاولة الحذف.");
  if (data?.length) return;
  const separator = path.lastIndexOf("/");
  const name = path.slice(separator + 1);
  const check = await store.list(path.slice(0,separator),{search:name});
  if (check.error || check.data?.some(file => file.name === name))
    throw new Error("الملف ما زال في التخزين. أعد محاولة الحذف.");
}

async function deleteListing(slug) {
  if (busy) return;
  let task = pendingListingDeletes.get(slug);
  const listing = listings.get(slug);
  if (!task && (!listing || !confirm("حذف «" + listing.title + "» نهائيًا مع الغلاف والصور والفيديوهات؟"))) return;
  busy = true;
  try {
    if (!task) {
      const {data,error} = await client.from(table).delete().eq("slug",slug)
        .eq("updated_at",listing.updated_at).select("slug").maybeSingle();
      if (error || !data) throw new Error("تعذر حذف العرض. حدّث الصفحة وأعد المحاولة.");
      task = {slug,title:listing.title,files:[listing.cover,...listing.photos,...listing.videos].filter(Boolean)};
      pendingListingDeletes.set(slug,task);
      listings.delete(slug);
      if (current?.slug === slug) choose("");
      renderListings();
    }
    while (task.files.length) {
      await removeStoredFile(task.files[0]);
      task.files.shift();
    }
    pendingListingDeletes.delete(slug);
    renderListings();
    show("تم حذف العرض وملفاته نهائيًا.");
  } catch (error) {
    show(error.message);
    renderListings();
  } finally { busy = false; }
}

async function deleteMedia(key,item) {
  if (busy) return;
  const saved = !!item.path;
  const path = item.path ?? uploads.get(item.file);
  const unpublish = saved && key === "cover" && current?.published;
  if (saved && !item.detached && !confirm(unpublish
      ? "حذف الغلاف نهائيًا سيخفي العرض حتى ترفع غلافًا جديدًا وتنشره. هل تريد المتابعة؟"
      : "حذف الملف نهائيًا من العرض والتخزين؟")) return;
  busy = true;
  try {
    if (saved && !item.detached) {
      const changes = {
        [key]: key === "cover" ? "" : current[key].filter(value => value !== path),
        updated_at: new Date().toISOString()
      };
      if (unpublish) changes.published = false;
      const {data,error} = await client.from(table).update(changes)
        .eq("slug",current.slug).eq("updated_at",current.updated_at).select().maybeSingle();
      if (error || !data) throw new Error("تعذر تعديل العرض. حدّث الصفحة وأعد المحاولة.");
      current = data;
      listings.set(data.slug,data);
      renderListings();
      get("hide").hidden = !data.published;
      get("draft").hidden = data.published;
      get("publish").textContent = data.published ? "حفظ التعديلات المنشورة" : "نشر العرض";
      item.detached = true;
    }
    if (path) await removeStoredFile(path);
    mediaItems[key].splice(mediaItems[key].indexOf(item),1);
    if (item.url) URL.revokeObjectURL(item.url);
    show(unpublish ? "اتحذف الغلاف واتخفى العرض. ارفع غلافًا جديدًا لإعادة النشر." : "تم حذف الملف.");
  } catch (error) { show(error.message); }
  finally { busy = false; renderPreviews(); }
}

async function filesFor(key) {
  const paths = [];
  for (const item of mediaItems[key]) {
    if (item.removed || item.detached) continue;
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
  if (Object.values(mediaItems).some(items => items.some(item => item.detached))) {
    show("أكمل حذف الملفات المعلقة أولًا."); return;
  }
  busy = true;
  const controls = [get("draft"),get("publish"),get("hide"),...form.querySelectorAll("fieldset")];
  controls.forEach(control => { control.disabled = true; });
  try {
    const row = hide ? {...current} : Object.fromEntries(fields.map(key => [key,form.elements.namedItem(key).value.trim()]));
    if (!hide && (!row.title || !row.location)) throw new Error("العنوان والموقع مطلوبان.");
    if (row.map_url && !/^https:\/\//i.test(row.map_url)) throw new Error("استخدم رابط خريطة يبدأ بـ HTTPS.");
    const published = hide ? false : publish || !!current?.published;
    if (published && (!row.description || !row.license || !mediaItems.cover.some(item => !item.removed && !item.detached)))
      throw new Error("أضف الوصف ورقم ترخيص الإعلان والغلاف قبل النشر.");
    show("جارٍ حفظ العرض…");
    if (!hide) for (const key of Object.keys(sizes)) row[key] = await filesFor(key);
    Object.assign(row,{slug:draftSlug,published,updated_at:new Date().toISOString()});
    const mutation = client.from(table);
    const query = current
      ? mutation.update(row).eq("slug",current.slug).eq("updated_at",current.updated_at)
      : mutation.insert(row);
    const {data,error} = await query.select().maybeSingle();
    if (!error && !data) throw new Error("العرض اتعدل من جلسة أخرى. حدّث الصفحة قبل الحفظ.");
    if (error) throw new Error("تعذر حفظ العرض. تأكد من الصلاحية وحاول مجددًا.");
    const previousCover = current?.cover;
    if (previousCover && previousCover !== data.cover) {
      try { await removeStoredFile(previousCover); }
      catch {
        listings.set(data.slug,data);
        renderListings();
        choose(data.slug);
        mediaItems.cover.push({path:previousCover,detached:true});
        renderPreviews();
        show("تم الحفظ. أعد محاولة حذف الغلاف السابق من التخزين.");
        return;
      }
    }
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
window.addEventListener("beforeunload",event => { if (dirty || busy || pendingListingDeletes.size || Object.values(mediaItems).some(items => items.some(item => item.detached))) { event.preventDefault(); event.returnValue = ""; } });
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
  const params = new URLSearchParams(location.search);
  const slug = params.get("edit") || params.get("delete");
  choose(listings.has(slug) ? slug : "");
  get("status").textContent = "";
  get("admin").hidden = false;
  show("");
  if (params.has("delete") && listings.has(slug)) void deleteListing(slug);
}
client.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") { get("admin").hidden = true; show("انتهت جلسة الدخول."); }
});
init().catch(() => show("تعذر التحقق من الجلسة."));
