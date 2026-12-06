"use strict";

const get = id => document.getElementById(id);
const adminPreview = document.body.dataset.context === "property-preview";
const previewStorage = {
  getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem(key,value) {
    (localStorage.getItem(key) !== null ? localStorage : sessionStorage).setItem(key,value);
  },
  removeItem(key) { sessionStorage.removeItem(key); localStorage.removeItem(key); }
};
const auth = adminPreview ? {storage:previewStorage,detectSessionInUrl:false} :
  {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const client = window.supabase.createClient(SAFWAT_CONFIG.url,SAFWAT_CONFIG.publishableKey,{auth});
const bucket = client.storage.from("safwat-property-media");
const selection = new URLSearchParams(location.search).get("property");
let authorized = false;
let signedOut = false;
const content = get("content");
const defaultPhone = "+966551204411";
const companySettings = !adminPreview
  ? fetch("/company-settings.json", {signal:AbortSignal.timeout(3000)})
      .then(response => response.ok ? response.json() : {})
      .catch(() => ({}))
  : Promise.resolve({});

function contactNumber(value) {
  const clean = String(value ?? "").replace(/[\s()-]/g, "");
  const canonical = /^05\d{8}$/.test(clean) ? "+966" + clean.slice(1) : "+" + clean.replace(/^\+/, "");
  return /^\+[1-9]\d{7,14}$/.test(canonical) ? canonical : "";
}

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(text,href) {
  const node = element("a",text,"action");
  node.href = href;
  return node;
}
function media(type,path,label) {
  const node = element(type);
  if (type === "img") { node.alt = label; node.loading = "lazy"; }
  else { node.controls = true; node.preload = "none"; node.playsInline = true; }
  node.hidden = true;
  void bucket.createSignedUrl(path,300).then(({data,error}) => {
    if (!error && data?.signedUrl) { node.src=data.signedUrl; node.hidden=false; }
  });
  return node;
}

function chips(row) {
  const group = element("div","","chips");
  for (const value of [row.kind,{sale:"بيع",rent:"إيجار"}[row.transaction_type],row.area,row.price].filter(Boolean)) group.append(element("span",value,"chip"));
  return group;
}
function cover(row) {
  const image = media("img",row.cover,row.title);
  image.className = "cover";
  return image;
}
function contactActions(company,row) {
  const phone=contactNumber(row?.details?.phone)||contactNumber(company?.primary_phone)||defaultPhone;
  const whatsapp=contactNumber(row?.details?.whatsapp)||contactNumber(company?.whatsapp)||defaultPhone;
  const message=row?.inquiry?.trim()||company?.whatsapp_message?.trim()||
    (row ? "السلام عليكم، أود الاستفسار عن " + row.title : "");
  const call=link("اتصال","tel:"+phone);
  const chat=link("واتساب","https://wa.me/"+whatsapp.slice(1)+(message?"?text="+encodeURIComponent(message):""));
  chat.classList.add("whatsapp-action");
  const logo=element("img");
  logo.src="/brand/whatsapp.svg";
  logo.alt="";
  chat.prepend(logo);
  call.addEventListener("click",()=>window.safwatMarketing?.contact("phone"));
  chat.addEventListener("click",()=>window.safwatMarketing?.contact("whatsapp"));
  return [call,chat];
}
function setFixedContacts(company,row) {
  const rail=get("fixed-public-contacts");
  if (!rail) return;
  rail.replaceChildren(...contactActions(company,row));
  rail.hidden=false;
}
function showCard(row,company) {
  const card = element("article","","card");
  const url = "/properties/" + encodeURIComponent(row.slug) + "/";
  if (row.cover) card.append(cover(row));
  const body = element("div","","card-body");
  const actions = element("div","","listing-actions");
  const cluster = element("div","","listing-contact");
  cluster.append(...contactActions(company,row));
  actions.append(cluster,link("استعراض العقار",url));
  body.append(element("p",row.location,"location"),element("h2",row.title),chips(row),actions);
  card.append(body);
  content.append(card);
}
function showDetails(row, company) {
  document.title = row.title + " | صفوة الإنجاز";
  get("title").textContent = row.title;
  if (adminPreview) {
    get("manage").href = "../?edit=" + encodeURIComponent(row.slug) + "#listing";
    get("manage").hidden = false;
  } else {
    get("back").href = "/properties/listings/";
    const canonical = new URL("/properties/" + encodeURIComponent(row.slug) + "/", location.origin);
    const canonicalLink = element("link");
    canonicalLink.rel = "canonical";
    canonicalLink.href = canonical.href;
    document.head.append(canonicalLink);
    for (const [property, value] of [["og:title", document.title], ["og:description", row.description], ["og:url", canonical.href]]) {
      if (!value) continue;
      const meta = element("meta");
      meta.setAttribute("property", property);
      meta.content = value;
      document.head.append(meta);
    }
    const visibleUrl = new URL(location.href);
    visibleUrl.pathname = canonical.pathname;
    visibleUrl.searchParams.delete("property");
    history.replaceState(history.state, "", visibleUrl);
    get("back").textContent = "‹ العروض العقارية";
  }
  const intro = element("article","","card");
  if (row.cover) intro.append(cover(row));
  const introBody = element("div","","card-body");
  introBody.append(element("p",row.location,"location"),chips(row));
  if (row.reference) introBody.append(element("p","مرجع العرض: " + row.reference,"location"));
  if (row.license) introBody.append(element("p","ترخيص الإعلان العقاري: " + row.license,"location"));
  if (!adminPreview) {
    setFixedContacts(company,row);
    if (/^https:\/\//i.test(row.map_url)) introBody.append(link("الموقع على الخريطة",row.map_url));
  }
  intro.append(introBody);
  content.append(intro);
  if (row.description || row.features) {
    const specs = element("section","","property-section");
    if (row.description) specs.append(element("h2","التفاصيل"),element("p",row.description,"description"));
    if (row.features) {
      const list = element("ul");
      for (const item of row.features.split("\n").map(line => line.trim()).filter(Boolean)) list.append(element("li",item));
      specs.append(element("h2","المواصفات"),list);
    }
    content.append(specs);
  }
  for (const [title,files,type] of [["معرض الصور",row.photos,"img"],["جولة الفيديو",row.videos,"video"]]) {
    if (!files.length) continue;
    const section = element("section","","property-section");
    const gallery = element("div","","gallery");
    files.forEach((path,index) => gallery.append(media(type,path,row.title + " " + (index + 1))));
    section.append(element("h2",title),gallery);
    content.append(section);
  }
}

async function renderPreview(row) {
  const view=await import("/cms01/render.mjs");
  const objects=view.mediaFiles(row);
  const urls=new Map(await Promise.all(objects.map(async path=>{
    const result=await bucket.createSignedUrl(path,300);
    return [path,result.data?.signedUrl ?? ""];
  })));
  if(!authorized)return;
  document.title=row.title+" | صفوة الإنجاز";
  get("title").hidden=true;
  get("manage").href="../?edit="+encodeURIComponent(row.slug)+"#listing";
  get("manage").hidden=false;
  content.className="cms-detail";
  content.innerHTML=view.detail(row,{media:path=>urls.get(path),preview:true});
}

async function init() {
  if (!adminPreview && !selection) void companySettings.then(company=>setFixedContacts(company));
  if (adminPreview) {
    const {data:{session}} = await client.auth.getSession();
    if (!session) { get("status").textContent = "سجّل الدخول إلى لوحة التحكم لفتح المعاينة."; return; }
    const {data:role,error} = await client.rpc("safwat_v2_access_role");
    if (signedOut) return;
    if (error || role !== "OWNER_ADMIN") { get("status").textContent = "هذه المعاينة متاحة لمدير العقارات."; return; }
    authorized = true;
  }
  let query = client.from("safwat_property_listings")
    .select("slug,title,kind,transaction_type,location,price,area,reference,license,map_url,description,features,inquiry,cover,photos,videos,details,posters,video_details");
  if (!adminPreview || !selection) query = query.eq("published",true);
  if (selection) query = query.eq("slug",selection).limit(1);
  else query = query.order("updated_at",{ascending:false}).limit(60);
  const {data,error} = await query;
  if (adminPreview && !authorized) return;
  if (error) { get("status").textContent = "تعذر تحميل العروض الآن."; return; }
  if (!data.length) { get("status").textContent = selection ? "هذا العرض غير متاح." : "لا توجد عروض جديدة منشورة حاليًا."; return; }
  get("status").hidden = true;
  if (selection && adminPreview) await renderPreview(data[0]);
  else if (selection) showDetails(data[0], await companySettings);
  else {
    const company=await companySettings;
    content.className = "list";
    const picker = get("public-transaction-filter");
    if (!picker) { data.forEach(row=>showCard(row,company)); return; }
    picker.parentElement.hidden = false;
    const render = () => {
      const matches = data.filter(row => !picker.value || picker.value === row.transaction_type);
      content.replaceChildren();
      get("status").hidden = Boolean(matches.length);
      get("status").textContent = matches.length ? "" : "لا توجد عروض مطابقة.";
      matches.forEach(row=>showCard(row,company));
    };
    picker.onchange = render;
    render();
  }
}
if (adminPreview) client.auth.onAuthStateChange(event => {
  if (event !== "SIGNED_OUT") return;
  signedOut = true;
  authorized = false;
  content.replaceChildren();
  get("manage").hidden = true;
  get("title").textContent = "معاينة العقار";
  document.title = "معاينة العقار | صفوة الإنجاز";
  get("status").hidden = false;
  get("status").textContent = "انتهت جلسة الدخول.";
});
init().catch(() => { get("status").textContent = "تعذر تحميل العروض الآن."; });
