const toLatinDigits = value => String(value ?? "").replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/٫/g,".").replace(/٬/g,",");
import {reserved as fixedSlugs} from "/cms01/render.mjs";
import {MAX_MEDIA_BYTES,abandonMediaTransfer,sendMedia} from "./resumable.js";
import {draftRecoveryIdentity,fingerprint,InvalidMediaCheckpoint,openMediaJournal,recoveryScope} from "./media-journal.js";

if(window.parent!==window && new URLSearchParams(location.search).get("embed")==="1"){
 document.body.classList.add("review-embedded");
 const content=document.querySelector("main");
 document.querySelector("body > header")?.remove();
 content?.querySelector(":scope > h1")?.remove();
 content?.querySelector(".dashboard-bottom-nav")?.remove();
 if(content)new ResizeObserver(()=>{
  const height=Math.ceil(content.getBoundingClientRect().height);
  window.parent.postMessage({safwatPropertyEditorHeight:Math.max(240,height+16)},location.origin);
 }).observe(content);
}

const get = id => document.getElementById(id);
const form = get("listing");
const bucket = "safwat-property-media";
const table = "safwat_property_listings";
const fields = ["title","kind","transaction_type","location","price","area","reference","license","map_url","description","features","inquiry"];
const sizes = {cover:1,photos:30,videos:5,posters:5};
const detailFields = ["city","district","availability","rental_period","land_area","built_area","rooms","bathrooms","usage","halls","floor","phone","whatsapp"];
const unitFields = [["title","العنوان"],["description","الوصف"],["area","المساحة"],["specifications","المواصفات"],["availability","التوفر"]];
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
const transfers = new WeakMap();
const transferNumber = new Intl.NumberFormat("en-US");
let current;
let draftSlug;
let busy = false;
let dirty = false;
let sessionEnded = false;
let ownerAccount;
const ownerSession=new AbortController();
let mediaItems = {};
const pendingListingDeletes = new Map();
const previewUrls = [];
const mediaNames = {cover:"الغلاف",photos:"صورة",videos:"فيديو",posters:"ملصق فيديو"};
function addUnit(values={}) {
  if (get("units").children.length >= 30) return;
  const unit = node("fieldset");
  unit.className = "unit-fields grid";
  for (const [key,label] of unitFields) {
    const wrap=node("label",label), input=node(key==="description"||key==="specifications"?"textarea":"input");
    input.dataset.unitField=key; input.value=key==="area"?toLatinDigits(values[key]):values[key]??""; input.maxLength=key==="description"||key==="specifications"?1000:150; wrap.append(input); unit.append(wrap);
  }
  unit.append(button("إزالة الوحدة",()=>{unit.remove();dirty=true;})); get("units").append(unit);
}
function readDetails() {
  const result=Object.fromEntries(detailFields.map(key=>[key,form.elements.namedItem(key).value.trim()]));
  if(form.elements.transaction_type.value!=="rent") delete result.rental_period;
  result.negotiable=form.elements.negotiable.checked;
  result.units=[...get("units").children].map(section=>Object.fromEntries([...section.querySelectorAll("[data-unit-field]")].map(i=>[i.dataset.unitField,i.value.trim()]))).filter(row=>Object.values(row).some(Boolean));
  if(result.units.some(unit=>!unit.title)) throw new Error("أضف عنوانًا لكل دور أو وحدة.");
  return result;
}
function syncRental() {
  get("rental-period").hidden=form.elements.transaction_type.value!=="rent";
  for(const label of form.querySelectorAll("[data-building-field]")) label.hidden=form.elements.kind.value==="أرض";
}
form.elements.kind.onchange=syncRental;

let editorOpen = false;
function switchEditor(visible) {
  editorOpen = visible;
  get("property-library-view").hidden = visible;
  form.hidden = !visible;
}
function show(message) { get(get("admin").hidden ? "status" : editorOpen ? "editor-status" : "library-status").textContent = message; }
function node(tag,text) {
  const item = document.createElement(tag);
  if (text) item.textContent = toLatinDigits(text);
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
  const publication = node("small", current.published ? "جارٍ التحقق من الصفحة العامة…" : "مسودة · الرابط محجوز");
  publication.setAttribute("role", "status");
  panel.append(publication);
  if (current.published) {
    const open = node("a","فتح الصفحة العامة");
    open.href = url;
    open.target = "_blank";
    open.rel = "noopener";
    const share = node("a","مشاركة على واتساب");
    share.href = "https://wa.me/?text=" + encodeURIComponent(current.title + "\n" + url);
    share.target = "_blank";
    share.rel = "noopener";
    const verify = button("إعادة التحقق", () => void verifyPublicUrl());
    panel.append(verify);
    void verifyPublicUrl();
    async function verifyPublicUrl() {
      open.remove();
      share.remove();
      verify.disabled = true;
      publication.textContent = "النشر مسجل · جارٍ التحقق من الرابط";
      try {
        const response = await fetch(url, {cache:"no-store", redirect:"error", signal:AbortSignal.timeout(8000)});
        if (response.status === 404) {
          publication.textContent = "الرابط غير متاح على الموقع العام";
          return;
        }
        if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) throw new Error("Invalid response");
        const page = new DOMParser().parseFromString(await response.text(),"text/html");
        if (page.querySelector('link[rel="canonical"]')?.getAttribute("href") !== url ||
            !page.querySelector('meta[property="og:image"]')?.content) throw new Error("Wrong page");
        publication.textContent = "منشور · تم التحقق من الرابط";
        publication.after(open, share);
      } catch {
        publication.textContent = "تعذر التحقق من صفحة النشر";
      } finally {
        verify.disabled = false;
      }
    }
  }
}

function hasPendingMedia() {
  return Object.values(mediaItems).some(items => items.some(item =>
    item.detached || (item.file && (uploads.has(item.file)||transfers.has(item.file)))));
}

function choose(slug, focus = false) {
  if (focus && (busy || pendingListingDeletes.size)) return;
  if (focus && hasPendingMedia()) {
    show("أعد محاولة الحفظ أو أكمل حذف الملفات المعلقة قبل الانتقال إلى عرض آخر."); return;
  }
  if (focus && (busy || (dirty && !confirm("تجاهل التغييرات غير المحفوظة؟")))) return;
  current = listings.get(slug);
  draftSlug = current?.slug ?? crypto.randomUUID();
  dirty = false;
  form.reset();
  for (const key of fields) if (current) form.elements.namedItem(key).value = ["price","area"].includes(key)?toLatinDigits(current[key]):current[key] ?? "";
  for(const key of detailFields) form.elements.namedItem(key).value=["land_area","built_area","rooms","bathrooms","halls","floor","phone","whatsapp"].includes(key)?toLatinDigits(current?.details?.[key]):current?.details?.[key]??"";
  if(current&&!form.elements.city.value) form.elements.city.value=current.location;
  form.elements.negotiable.checked=current?.details?.negotiable===true;
  get("units").replaceChildren();
  for(const unit of current?.details?.units??[]) addUnit(unit);
  syncRental();
  syncMapLink();
  get("hide").hidden = !current?.published;
  get("draft").hidden = !!current?.published;
  get("publish").textContent = current?.published ? "حفظ التعديلات المنشورة" : "نشر العرض";
  get("editor-title").textContent = current ? "تعديل · " + current.title : "عرض جديد";
  for (const url of previewUrls.splice(0)) URL.revokeObjectURL(url);
  mediaItems = {
    cover: current?.cover ? [{path:current.cover}] : [],
    photos: (current?.photos ?? []).map(path => ({path})),
    videos: (current?.videos ?? []).map(path => ({path,title:current.video_details?.[path]?.title??"",posterPath:current.video_details?.[path]?.poster??""})),
    posters: (current?.posters ?? []).map(path => ({path}))
  };
  renderPreviews();
  renderMarketingLink();
  if (focus) { switchEditor(true); show(""); get("editor-title").focus(); }
  return true;
}

const listingCoverUrls = new Set();
function clearListingCovers() {
  for (const url of listingCoverUrls) URL.revokeObjectURL(url);
  listingCoverUrls.clear();
}
function publicationState(item) {
  return item.published ? "published" : item.details?.publication_status === "paused" ? "paused" : "draft";
}
const publicationNames = {published:"منشور", paused:"موقوف", draft:"مسودة"};
const transactionNames = {sale:"للبيع",rent:"للإيجار"};


const cmsIcons = {
  eye: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z",
  phone: "M4 3h4l2 5-2 2a13 13 0 0 0 6 6l2-2 5 2v4c-8 3-20-9-17-17Z",
  chat: "M3 12a9 9 0 1 1 4 7l-4 2 1-5Zm5-1h8m-8 4h5",
  trash: "M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3m-5 4v7m4-7v7",
  edit: "m3 16 13-13 5 5L8 21H3Zm10-10 5 5",
  publish: "M3 10v5h5l9 5V5l-9 5Zm5 5 2 6m7-10h4",
  pause: "M9 5v14m6-14v14",
  add: "M12 4v16M4 12h16"
};
function cmsIcon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns,"svg");
  const path = document.createElementNS(ns,"path");
  for (const [key,value] of Object.entries({class:"ui-icon",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.9","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"})) svg.setAttribute(key,value);
  path.setAttribute("d",cmsIcons[name]);
  svg.append(path);
  return svg;
}

const listingStatsCache = new Map();
const statEvents = [
  ["views","المشاهدات","eye","property_page_view"],
  ["phone","نقرات الهاتف","phone","phone_button_click"],
  ["whatsapp","نقرات واتساب","chat","whatsapp_button_click"]
];
const statsObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    statsObserver.unobserve(entry.target);
    readListingStats(entry.target);
  }
},{rootMargin:"100px"});
function listingMeasurements(slug) {
  const list = node("dl");
  list.className = "property-measurements";
  list.setAttribute("aria-label","قياس العقار خلال آخر 30 يومًا");
  list.dataset.slug = slug;
  for (const [name,label,icon,event] of statEvents) {
    const slot = node("div");
    slot.className = name;
    const value = node("dd","—");
    value.dataset.event = event;
    value.title = "غير متاح";
    slot.append(cmsIcon(icon),node("dt",label),value);
    list.append(slot);
  }
  statsObserver.observe(list);
  return list;
}
function readListingStats(list) {
  const slug = list.dataset.slug;
  const through = Date.now();
  let request = listingStatsCache.get(slug);
  if (!request || through - request.at > 120000) {
    const from = through - 30*86400000;
    request = {at:through,data:Promise.resolve(client.rpc("safwat_v2_live",{
      from_time:new Date(from).toISOString(),through_time:new Date(through).toISOString(),
      include_test:SAFWAT_CONFIG.staging === true,property_filter:slug,source_filter:null
    })).then(({data,error}) => error ? undefined : data?.counts).catch(() => undefined)};
    listingStatsCache.set(slug,request);
  }
  void request.data.then(counts => {
    if (!counts || !Object.keys(counts).length || !list.isConnected) return;
    for (const value of list.querySelectorAll("[data-event]")) {
      const count = counts[value.dataset.event] ?? 0;
      if (count == null || !Number.isInteger(Number(count)) || Number(count)<0) continue;
      value.textContent = transferNumber.format(Number(count));
      value.removeAttribute("title");
    }
  });
}

const listingNumber = new Intl.NumberFormat("en-US",{maximumFractionDigits:2});
function formatListingQuantity(input) {
  const value = toLatinDigits(String(input ?? "")).trim();
  const number = value.replaceAll(",","").replaceAll("٬","").replaceAll("٫",".");
  return /^\d+(?:\.\d+)?$/.test(number) ? listingNumber.format(Number(number)) : value;
}

function renderListings() {
  clearListingCovers();
  const target = get("listing-list");
  const filter = get("listing-filter").value;
  const transaction = get("transaction-filter").value;
  const kind = get("kind-filter").value;
  const search = get("listing-search").value.trim().normalize("NFKC").toLowerCase();
  const all = [...listings.values()];
  get("count-all").textContent = transferNumber.format(all.length);
  for (const state of Object.keys(publicationNames)) {
    get("count-" + state).textContent = transferNumber.format(all.filter(item => publicationState(item) === state).length);
  }
  const images = all.reduce((sum,item) => sum + Number(Boolean(item.cover)) + (item.photos?.length ?? 0),0);
  const videos = all.reduce((sum,item) => sum + (item.videos?.length ?? 0),0);
  get("library-images").textContent = transferNumber.format(images);
  get("library-videos").textContent = transferNumber.format(videos);
  const pending = [...pendingListingDeletes.values()].map(task => button("إعادة محاولة حذف ملفات " + task.title, () => void deleteListing(task.slug)));
  const filtered = all.filter(item =>
    (filter === "all" || publicationState(item) === filter) &&
    (!transaction || item.transaction_type === transaction) &&
    (!kind || item.kind === kind) &&
    (!search || [item.title,item.location,item.reference].some(value =>
      String(value ?? "").normalize("NFKC").toLowerCase().includes(search))));
  filtered.sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  for (const previous of target.querySelectorAll(".property-measurements")) statsObserver.unobserve(previous);
  target.replaceChildren(...pending,...filtered.map(item => {
    const card = node("article");
    card.className = "listing-card";
    const cover = node("div","لا توجد صورة غلاف");
    cover.className = "listing-cover";
    if (item.cover) {
      cover.textContent = "جارٍ تحميل الغلاف…";
      void readPrivateMedia(item.cover).then(async response => {
        if (!response.ok) throw Error();
        const image = await response.blob();
        if (!cover.isConnected) return;
        const src = URL.createObjectURL(image);
        listingCoverUrls.add(src);
        const img = node("img");
        img.src = src;
        img.alt = item.title;
        cover.replaceChildren(img);
      }).catch(() => { cover.textContent = "تعذر تحميل الغلاف"; });
    }
    const media = node("div");
    media.className = "listing-media";
    const meta = node("div");
    meta.className = "listing-meta";
    const state = publicationState(item);
    const badge = node("span",publicationNames[state]);
    badge.className = "state-badge";
    badge.dataset.state = state;
    badge.prepend(cmsIcon(state === "paused" ? "pause" : "publish"));
    media.append(cover,badge);
    meta.append(node("h3",item.title));
    if (item.reference) {
      const reference = node("p","مرجع العقار " + toLatinDigits(item.reference));
      reference.className = "reference";
      meta.append(reference);
    }
    for (const value of [
      [item.kind,transactionNames[item.transaction_type],item.location].filter(Boolean).join(" · "),
      item.price != null && item.price !== "" && (formatListingQuantity(item.price) + " ر.س"), item.area != null && item.area !== "" && (formatListingQuantity(item.area) + " م²")]) {
      if (value) meta.append(node("p",value));
    }
    const actions = node("div");
    actions.className = "listing-actions";
    const edit = button("تعديل", () => choose(item.slug,true));
    edit.className = "primary";
    edit.prepend(cmsIcon("edit"));
    const publication = button(item.published ? "إيقاف النشر" : "نشر العقار", () => {
      if (!choose(item.slug,true)) return;
      if (item.published) {
        if (confirm("إيقاف نشر «" + item.title + "»؟")) void save(false,true);
      } else {
        get("publish").focus();
      }
    });
    publication.className = "publication";
    publication.prepend(cmsIcon(item.published ? "pause" : "publish"));
    const remove = button("", () => void deleteListing(item.slug));
    remove.append(cmsIcon("trash"));
    remove.className = "danger";
    remove.setAttribute("aria-label","حذف " + item.title);
    const preview = viewLink(item);
    preview.prepend(cmsIcon("eye"));
    if (document.body.classList.contains("review-embedded")) {
      preview.addEventListener("click",event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const media = {
          cover: item.cover ? [{path:item.cover}] : [],
          photos: (item.photos ?? []).map(path => ({path})),
          videos: (item.videos ?? []).map(path => ({path}))
        };
        showPropertyPreview(name => item[name] ?? item.details?.[name],media);
      });
    }
    actions.append(publication,edit,preview,remove);
    card.append(media,meta,listingMeasurements(item.slug),actions);
    return card;
  }));
  if (!filtered.length) target.append(node("p","لا توجد عقارات مطابقة."));
}
const privatePreviewUrls = new Set();
function clearPrivatePreviews() {
  for (const url of privatePreviewUrls) URL.revokeObjectURL(url);
  privatePreviewUrls.clear();
}

async function readPrivateMedia(path) {
  const token = await authenticatedOwnerToken();
  const endpoint = new URL(SAFWAT_CONFIG.privateMediaPath, location.origin);
  if (endpoint.origin !== location.origin) throw Error("مسار الوسائط الخاصة غير صالح.");
  endpoint.searchParams.set("path", path);
  const response = await fetch(endpoint, {
    headers: {authorization: "Bearer " + token},
    cache: "no-store",
    redirect: "error",
    signal: ownerSession.signal,
  });
  if (response.status === 401 || response.status === 403) endOwnerSession();
  return response;
}

function renderPreviews() {
  clearPrivatePreviews();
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
        else if (SAFWAT_CONFIG.privateMediaPath) {
          void readPrivateMedia(item.path).then(response => response.ok ? response.blob() : null)
            .then(blob => {
              if (!blob || !media.isConnected || sessionEnded) return;
              const url = URL.createObjectURL(blob);
              privatePreviewUrls.add(url);
              media.src = url;
            }).catch(() => {});
        } else {
          item.signed ??= client.storage.from(bucket).createSignedUrl(item.path,3600);
          item.signed.then(({data}) => { if (media.isConnected && data?.signedUrl) media.src = data.signedUrl; })
            .catch(() => {});
        }
        figure.append(media);
      }
      figure.append(caption);
      if(key==="videos"){
        const title=node("input"); title.value=item.title??""; title.maxLength=150; title.setAttribute("aria-label","عنوان الفيديو "+(index+1));
        title.oninput=()=>{item.title=title.value;dirty=true;};
        const poster=node("select"); poster.setAttribute("aria-label","ملصق الفيديو "+(index+1)); poster.add(new Option("بدون ملصق",""));
        for(const [i,p] of mediaItems.posters.entries()) if(!p.removed&&!p.detached) poster.add(new Option(p.file?.name??"ملصق "+(i+1),String(i)));
        const chosen=mediaItems.posters.findIndex(p=>p===item.poster||(item.posterPath&&p.path===item.posterPath));
        poster.value=chosen<0?"":String(chosen); poster.onchange=()=>{item.poster=poster.value===""?null:mediaItems.posters[Number(poster.value)];item.posterPath="";dirty=true;};
        figure.append(title,poster);
      }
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
    const selected = Array.from(input.files);
    input.value = "";
    if (!selected.length || busy) return;
    const fileIdentity = file => JSON.stringify([file.name,file.size,file.type,file.lastModified]);
    const seen = new Set(mediaItems[key].filter(item => !item.removed && item.file).map(item => fileIdentity(item.file)));
    const files = selected.filter(file => {
      const id = fileIdentity(file);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!files.length) { show("الملفات المحددة مضافة بالفعل."); return; }
    const expected = key === "videos" ? "video/" : "image/";
    if (files.some(file => !extensions[file.type] || !file.type.startsWith(expected) || !file.size || file.size > MAX_MEDIA_BYTES)) {
      show("راجع نوع الملف وحجمه. الحد الأقصى 50 ميغابايت."); return;
    }
    const total = (key === "cover" ? 0 : mediaItems[key].filter(item => !item.removed).length) + files.length;
    if (total > sizes[key]) { show("عدد الملفات يتجاوز الحد المسموح."); return; }
    if (key === "cover" && mediaItems.cover.some(item => item.file && transfers.has(item.file))) {
      show("أكمل حفظ الغلاف المعلق أو احذفه قبل اختيار بديل.");
      return;
    }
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
  if (!task && current?.slug === slug && hasPendingMedia()) {
    show("أكمل حفظ الوسائط المعلقة أو احذفها قبل حذف العرض.");
    return;
  }
  if (!task && (!listing || !confirm("حذف «" + listing.title + "» نهائيًا مع الغلاف والصور والفيديوهات؟"))) return;
  busy = true;
  try {
    if (!task) {
      const {data,error} = await client.from(table).delete().eq("slug",slug)
        .eq("updated_at",listing.updated_at).select("slug").maybeSingle();
      if (error || !data) throw new Error("تعذر حذف العرض. حدّث الصفحة وأعد المحاولة.");
      task = {slug,title:listing.title,files:[listing.cover,...listing.photos,...listing.videos,...(listing.posters??[])].filter(Boolean)};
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
  return navigator.locks.request(mediaLock(),{ifAvailable:true},lock=>{
    if (!lock) return show("انتظر انتهاء عملية الوسائط في التبويب الآخر.");
    return deleteMediaLocked(key,item);
  });
}
async function deleteMediaLocked(key,item) {
  if (busy || sessionEnded) return;
  const saved = !!item.path;
  const transfer = item.file ? transfers.get(item.file) : null;
  const path = item.path ?? uploads.get(item.file) ?? transfer?.path;
  const unpublish = saved && key === "cover" && current?.published;
  if (saved && !item.detached && !confirm(unpublish
      ? "حذف الغلاف نهائيًا سيخفي العرض حتى ترفع غلافًا جديدًا وتنشره. هل تريد المتابعة؟"
      : "حذف الملف نهائيًا من العرض والتخزين؟")) return;
  busy = true;
  try {
    if (saved && !item.detached) {
      const changes = {
        [key]: key === "cover" ? "" : (current[key]??[]).filter(value => value !== path),
        updated_at: new Date().toISOString()
      };
      if(key==="videos"||key==="posters"){
        changes.video_details=Object.fromEntries(Object.entries(current.video_details??{}).filter(([video])=>key!=="videos"||video!==path).map(([video,meta])=>[video,meta.poster===path?{...meta,poster:""}:meta]));
      }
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
      renderMarketingLink();
      item.detached = true;
    }
    if (!saved && path) {
      const slug = path.split("/")[0];
      const {data,error}=await client.from(table).select("cover,photos,videos,posters").eq("slug",slug)
        .abortSignal(ownerSession.signal).maybeSingle();
      if(error)throw Error("تعذر التحقق من مرجع الملف؛ لم يُحذف الملف.");
      if(data && [data.cover,...(data.photos??[]),...(data.videos??[]),...(data.posters??[])].includes(path)){
        throw Error("الملف مرتبط بعرض محفوظ بالفعل. حدّث الصفحة قبل تعديله.");
      }
      if (!uploads.has(item.file)) await abandonMediaTransfer({transfer,bucket,config:SAFWAT_CONFIG,session:authenticatedOwnerToken,sessionSignal:ownerSession.signal});
    }
    if (path) await removeStoredFile(path);
    if (item.file) {
      uploads.delete(item.file);
      transfer?.journal?.remove();
      transfers.delete(item.file);
    }
    mediaItems[key].splice(mediaItems[key].indexOf(item),1);
    if (item.url) URL.revokeObjectURL(item.url);
    show(unpublish ? "اتحذف الغلاف واتخفى العرض. ارفع غلافًا جديدًا لإعادة النشر." : "تم حذف الملف.");
  } catch (error) { show(error.message); }
  finally { busy = false; renderPreviews(); }
}

function showTransfer({file,offset,state,pause,message}){
  const progress=get("uploads-progress");
  get("upload-transfer").hidden=false;
  progress.max=file.size;
  progress.value=offset;
  const pct=state==="complete"?100:Math.floor(offset*100/file.size);
  get("transfer-status").textContent=toLatinDigits(file.name)+" · "+transferNumber.format(pct)+"% · "+transferNumber.format(offset)+" / "+transferNumber.format(file.size)+" بايت"+(state==="complete"?" · اكتمل الرفع":message?" · "+message:"");
  const stop=get("transfer-pause");
  stop.hidden=!pause;
  stop.onclick=pause||null;
}
function waitToResume(state){
  showTransfer(state);
  const resume=get("transfer-resume"),back=get("transfer-back");
  return new Promise((resolve,reject)=>{
    function cancel(){hide();reject(ownerSession.signal.reason);}
    function hide(){resume.hidden=true;back.hidden=true;resume.onclick=null;back.onclick=null;ownerSession.signal.removeEventListener("abort",cancel);}
    if(ownerSession.signal.aborted){cancel();return;}
    ownerSession.signal.addEventListener("abort",cancel,{once:true});
    resume.hidden=false;back.hidden=false;
    resume.onclick=()=>{hide();resolve();};
    back.onclick=()=>{hide();reject(new Error("الرفع غير مكتمل. احفظ مرة أخرى لاستئناف الملف."));};
  });
}
async function authenticatedOwnerToken(){
  const {data:{session}}=await client.auth.getSession();
  if(!session||session.user?.id!==ownerAccount)throw Error("تغير حساب الإدارة. افتح الصفحة من جديد.");
  return session.access_token;
}
function propertyReference(value){
  const normalized=value.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  return (/^\d/.test(normalized)?"property-"+normalized:normalized).slice(0,49).replace(/-$/,"");
}
const mediaLock = () => "safwat-media:" + recoveryScope(SAFWAT_CONFIG.url,ownerAccount,current?.slug ?? (propertyReference(form.elements.reference.value) || draftSlug));
async function checkMediaHeader(file){
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const matches=(at,signature)=>signature.every((byte,index)=>bytes[at+index]===byte);
  const text=(at,length)=>String.fromCharCode(...bytes.slice(at,at+length));
  const valid={
    "image/jpeg":()=>matches(0,[255,216,255]),
    "image/png":()=>matches(0,[137,80,78,71,13,10,26,10]),
    "image/webp":()=>text(0,4)==="RIFF"&&text(8,4)==="WEBP",
    "video/mp4":()=>text(4,4)==="ftyp",
    "video/webm":()=>matches(0,[26,69,223,163])
  };
  if(!valid[file.type]?.())throw Error("محتوى الملف لا يطابق نوع الوسائط المختار.");
  if(file.type.startsWith("image/")){
    try {
      const image=await createImageBitmap(file);
      image.close();
    } catch { throw Error("تعذر فك ترميز الصورة. اختر صورة سليمة."); }
    return;
  }
  const player=document.createElement("video");
  const url=URL.createObjectURL(file);
  try {
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>finish(false),12000);
      function finish(ok){
        clearTimeout(timeout);
        player.onloadeddata=player.onerror=null;
        if(ok)resolve();
        else reject(Error("تعذر فك ترميز أول إطار من الفيديو في هذا المتصفح."));
      }
      player.preload="auto";
      player.muted=true;
      player.onloadeddata=()=>finish(player.videoWidth>0);
      player.onerror=()=>finish(false);
      player.src=url;
    });
  } finally {
    player.removeAttribute("src");
    player.load();
    URL.revokeObjectURL(url);
  }
}
async function filesFor(key) {
  const paths = [];
  for (const item of mediaItems[key]) {
    if (item.removed || item.detached) continue;
    if (item.path) { paths.push(item.path); continue; }
    const file = item.file;
    if (!uploads.has(file)) {
      let transfer=transfers.get(file);
      if(!transfer){
        await checkMediaHeader(file);
        await authenticatedOwnerToken();
        const property=current ? current.slug : draftRecoveryIdentity(draftSlug,form.elements.reference.value);
        const scope=recoveryScope(SAFWAT_CONFIG.url,ownerAccount,property);
        const journal=await openMediaJournal(scope,key,file);
        let stored;
        try { stored=await journal.read(); }
        catch(error) {
          if(!(error instanceof InvalidMediaCheckpoint)||
             !confirm("سجل الاسترجاع المحلي تالف. بدء رفع جديد؟ سيبقى أي ملف سابق في التخزين للمراجعة."))throw error;
          journal.remove();
        }
        if(stored && !stored.path.startsWith(draftSlug+"/")) throw Error("ملف الاسترجاع لا يطابق العقار.");
        transfer=stored ?? {path:draftSlug+"/"+crypto.randomUUID()+"."+extensions[file.type],offset:0};
        transfer.journal=journal;
        transfers.set(file,transfer);
        if(stored) show("استرجاع الملف المطابق والتحقق من موضع الاستئناف…");
        if(stored?.complete || stored?.url){
          const response=SAFWAT_CONFIG.privateMediaPath ? await readPrivateMedia(transfer.path) : null;
          if (response && !response.ok && response.status!==404) throw Error("تعذر التحقق من ملف الاسترداد.");
          const data=response
            ? (response.ok ? await response.blob() : null)
            : (await client.storage.from(bucket).download(transfer.path)).data;
          await authenticatedOwnerToken();
          if(data){
            if(data.size!==file.size||await fingerprint(data)!==journal.digest) throw Error("الملف في التخزين لا يطابق بصمة الملف المحدد.");
            uploads.set(file,transfer.path);
            transfer.complete=true;
            transfer.offset=file.size;
            await journal.write(transfer);
          }else if(stored.complete){
            throw Error("تعذر التحقق من الملف المكتمل. أعد المحاولة بعد استعادة الاتصال.");
          }
        }
        if(!stored)await journal.write(transfer);
      }
      if(!uploads.has(file)){
        if(transfer.complete) throw Error("أعد فتح العقار للتحقق من الملف المكتمل.");
        const path=await sendMedia({file,transfer,bucket,config:SAFWAT_CONFIG,display:showTransfer,requestResume:waitToResume,sessionSignal:ownerSession.signal,session:authenticatedOwnerToken,checkpoint:state=>transfer.journal.write(state)});
        uploads.set(file,path);
      }
    }
    paths.push(uploads.get(file));
  }
  return key === "cover" ? paths[0] ?? "" : paths;
}

async function save(publish, hide = false) {
  return navigator.locks.request(mediaLock(),{ifAvailable:true},lock=>{
    if (!lock) return show("هذا العقار قيد الحفظ في تبويب آخر.");
    return saveLocked(publish,hide);
  });
}
async function saveLocked(publish, hide) {
  if (busy || sessionEnded) return;
  if (hide && hasPendingMedia()) {
    show("أكمل حفظ الوسائط المعلقة أو احذفها قبل إخفاء العرض.");
    return;
  }
  if (Object.values(mediaItems).some(items => items.some(item => item.detached))) {
    show("أكمل حذف الملفات المعلقة أولًا."); return;
  }
  busy = true;
  const controls = [get("draft"),get("publish"),get("hide"),...form.querySelectorAll("fieldset")];
  controls.forEach(control => { control.disabled = true; });
  try {
    const row = hide ? {...current} : Object.fromEntries(fields.map(key => [key,form.elements.namedItem(key).value.trim()]));
    if (!hide) row.location=[form.elements.district.value.trim(),form.elements.city.value.trim()].filter(Boolean).join("، ");
    if (!hide && (!row.title || !form.elements.city.value.trim())) throw new Error("العنوان والمدينة مطلوبان.");
    if (row.map_url && !/^https:\/\//i.test(row.map_url)) throw new Error("استخدم رابط خريطة يبدأ بـ HTTPS.");
    const published = hide ? false : publish || !!current?.published;
    row.transaction_type = row.transaction_type || null;
    if (published && !current?.published && !row.transaction_type) throw new Error("اختر نوع المعاملة قبل النشر.");
    if (published && (!row.description || !row.license || !mediaItems.cover.some(item => !item.removed && !item.detached)))
      throw new Error("أضف الوصف ورقم ترخيص الإعلان والغلاف قبل النشر.");
    show("جارٍ حفظ العرض…");
    if (hide) row.details={...current.details,publication_status:"paused"};
    if (!hide) {
      row.details=readDetails();
      if (current?.details?.publication_status === "paused" && !published) row.details.publication_status="paused";
      if(row.kind==="أرض") for(const key of ["built_area","rooms","bathrooms","halls","floor"]) delete row.details[key];
      if(!current && !hasPendingMedia()){
        const ref=propertyReference(row.reference);
        if(!ref && Object.values(mediaItems).some(items => items.some(item => item.file && !item.removed))) throw new Error("أدخل مرجعًا ثابتًا للعرض قبل رفع الوسائط حتى تتمكن من استئناف الرفع بعد إعادة فتح الصفحة.");
        if(fixedSlugs.has(ref)||listings.has(ref)) throw new Error("هذا الرابط محجوز لعقار أو صفحة قائمة.");
        draftSlug=ref||draftSlug;
      }
      for (const key of Object.keys(sizes)) row[key] = await filesFor(key);
      row.video_details=Object.fromEntries(mediaItems.videos.filter(i=>!i.removed&&!i.detached).map(i=>{
        const poster=i.poster?.path??uploads.get(i.poster?.file)??i.posterPath??"";
        return [i.path??uploads.get(i.file),{title:i.title?.trim()??"",poster:row.posters.includes(poster)?poster:""}];
      }));
    }
    ownerSession.signal.throwIfAborted();
    Object.assign(row,{slug:draftSlug,published,updated_at:new Date().toISOString()});
    const mutation = client.from(table);
    const query = current
      ? mutation.update(row).eq("slug",current.slug).eq("updated_at",current.updated_at)
      : mutation.insert(row);
    const {data,error} = await query.select().abortSignal(ownerSession.signal).maybeSingle();
    if(sessionEnded) return;
    if (!error && !data) throw new Error("العرض اتعدل من جلسة أخرى. حدّث الصفحة قبل الحفظ.");
    if (error) throw new Error(error.code==="23505" ? "هذا الرابط مستخدم أو محجوز. راجع مرجع العرض." : "تعذر حفظ العرض. تأكد من الصلاحية وحاول مجددًا.");
    const linked = new Set([data.cover,...(data.photos??[]),...(data.videos??[]),...(data.posters??[])]);
    for(const item of Object.values(mediaItems).flat()){
      const transfer=item.file && transfers.get(item.file);
      if(transfer && linked.has(transfer.path))transfer.journal?.remove();
    }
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
  } catch (error) { if(!sessionEnded)show(error.message); }
  finally {
    busy = false;
    controls.forEach(control => { control.disabled = false; });
  }
}

get("add-unit").onclick=()=>{addUnit();dirty=true;};
form.elements.transaction_type.onchange=syncRental;
get("new-listing").onclick = () => choose("",true);
get("kind-filter").onchange = get("transaction-filter").onchange = get("listing-filter").onchange = get("listing-search").oninput = renderListings;
get("editor-back").onclick = () => {
  if (busy || pendingListingDeletes.size || hasPendingMedia()) {
    show("أكمل حفظ الوسائط أو حذفها قبل العودة إلى المكتبة.");
    return;
  }
  if (dirty && !confirm("تجاهل التغييرات غير المحفوظة؟")) return;
  choose("");
  switchEditor(false);
  get("new-listing").focus();
};
for (const layout of ["grid","list"]) {
  get(layout + "-layout").onclick = () => {
    get("listing-list").classList.toggle("list-mode",layout === "list");
    get("grid-layout").setAttribute("aria-pressed",String(layout === "grid"));
    get("list-layout").setAttribute("aria-pressed",String(layout === "list"));
  };
}
const previewDialog = get("draft-preview");
const dialogMediaUrls = new Set();
get("close-preview").onclick = () => previewDialog.close();
previewDialog.addEventListener("close",() => {
  for (const url of dialogMediaUrls) URL.revokeObjectURL(url);
  dialogMediaUrls.clear();
  get("draft-preview-content").replaceChildren();
});
function showPropertyPreview(read,mediaByType) {
  const body = get("draft-preview-content");
  const value = name => String(read(name) ?? "").trim();
  body.replaceChildren(node("h3",value("title") || "عقار بدون عنوان"));
  for (const name of ["reference","kind","city","district","price","area","description","license"]) {
    if (value(name)) body.append(node("p",value(name)));
  }
  for (const type of ["cover","photos","videos"]) {
    for (const media of mediaByType[type].filter(item => !item.removed && !item.detached)) {
      const element = node(type === "videos" ? "video" : "img");
      if (type === "videos") {
        element.controls = true;
        element.preload = "metadata";
      } else element.alt = value("title") || "صورة العقار";
      body.append(element);
      const populate = blob => {
        if (!element.isConnected) return;
        const url = URL.createObjectURL(blob);
        dialogMediaUrls.add(url);
        element.src = url;
      };
      if (media.file) populate(media.file);
      else void readPrivateMedia(media.path).then(async response => {
        if (!response.ok) throw Error();
        populate(await response.blob());
      }).catch(() => element.replaceWith(node("p","تعذر تحميل الوسائط.")));
    }
  }
  previewDialog.showModal();
}
get("preview-draft").onclick = () => showPropertyPreview(name => form.elements.namedItem(name).value,mediaItems);
function syncMapLink() {
  const input = form.elements.map_url.value.trim();
  const link = get("map-preview");
  if (!link) return;
  let url;
  try { url = new URL(input); } catch {}
  link.hidden = url?.protocol !== "https:";
  if (!link.hidden) link.href = url.href;
  const load=get("map-load"), frame=get("map-frame");
  if(!load||!frame)return;
  load.hidden=true;frame.hidden=true;frame.removeAttribute("src");
  if(link.hidden||!["www.google.com","maps.google.com","www.openstreetmap.org","openstreetmap.org"].includes(url.hostname))return;
  const coordinates=url.searchParams.get("q")?.match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/)
    ?? url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),/)
    ?? url.hash.match(/^#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/);
  if(!coordinates)return;
  const lat=Number(coordinates[1]),lon=Number(coordinates[2]),padding=.003;
  if(Math.abs(lat)>85||Math.abs(lon)>179.99)return;
  load.hidden=false;
  load.onclick=()=>{
    const embed=new URL("https://www.openstreetmap.org/export/embed.html");
    embed.search=new URLSearchParams({bbox:[lon-padding,lat-padding,lon+padding,lat+padding].join(","),layer:"mapnik",marker:[lat,lon].join(",")});
    frame.src=embed.href;frame.hidden=false;load.hidden=true;
  };
}
form.elements.map_url.addEventListener("input",syncMapLink);
form.addEventListener("input",event => { if (event.target.type !== "file") dirty = true; });
window.addEventListener("beforeunload",event => { if (dirty || busy || pendingListingDeletes.size || hasPendingMedia()) { event.preventDefault(); event.returnValue = ""; } });
form.addEventListener("submit",event => { event.preventDefault(); void save(event.submitter?.value === "publish"); });
get("hide").addEventListener("click",() => { if (current?.published && (!dirty || confirm("إخفاء العرض وتجاهل التعديلات غير المحفوظة؟"))) void save(false,true); });

async function init() {
  const {data:{session}} = await client.auth.getSession();
  if (sessionEnded) return;
  if (!session) { show("سجّل الدخول من لوحة التحكم ثم افتح إدارة العقارات."); return; }
  const {data:role,error:roleError} = await client.rpc("safwat_v2_access_role");
  if (sessionEnded) return;
  if (roleError || role !== "OWNER_ADMIN") { show("إدارة العقارات متاحة للمدير."); return; }
  ownerAccount=session.user.id;
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const {data,error} = await client.from(table).select("*").order("slug").range(offset,offset + pageSize - 1);
    if (sessionEnded) return;
    if (error || !Array.isArray(data)) { show("تعذر تحميل العروض. حاول تحديث الصفحة."); return; }
    data.forEach(item => listings.set(item.slug,item));
    if (data.length < pageSize) break;
  }
  renderListings();
  const params = new URLSearchParams(location.search);
  const slug = params.get("edit") || params.get("delete");
  choose(listings.has(slug) ? slug : "");
  get("status").textContent = "";
  get("admin").hidden = false;
  switchEditor(params.has("edit") && listings.has(slug));
  show("");
  if (params.has("delete") && listings.has(slug)) void deleteListing(slug);
}
function endOwnerSession() {
  if (sessionEnded) return;
  sessionEnded = true;
  ownerSession.abort(new Error("انتهت جلسة الإدارة. افتح الصفحة مجددًا."));
  clearPrivatePreviews();
  clearListingCovers();
  get("draft-preview").close();
  listings.clear();
  get("listing-list").replaceChildren();
  choose("");
  get("admin").hidden = true;
  show("انتهت صلاحية الدخول إلى الإدارة.");
}

async function checkOwnerRole() {
  if (!ownerAccount || sessionEnded || document.hidden) return;
  const {data, error} = await client.rpc("safwat_v2_access_role");
  if ((!error && data !== "OWNER_ADMIN") || error?.code === "PGRST301") endOwnerSession();
}

client.auth.onAuthStateChange((event,session) => {
  if (event === "SIGNED_OUT" || (ownerAccount && session?.user?.id && session.user.id!==ownerAccount)) {
    endOwnerSession();
  }
});
if (SAFWAT_CONFIG.privateMediaPath) {
  window.addEventListener("focus", () => void checkOwnerRole().catch(() => {}));
  const roleTimer = setInterval(() => void checkOwnerRole().catch(() => {}), 15000);
  window.addEventListener("pagehide", () => {
    clearInterval(roleTimer);
    clearListingCovers();
    clearPrivatePreviews();
  }, {once:true});
}
init().catch(() => show("تعذر التحقق من الجلسة."));
