"use strict";

const get = id => document.getElementById(id);
const client = window.supabase.createClient(SAFWAT_CONFIG.url,SAFWAT_CONFIG.publishableKey,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
const bucket = client.storage.from("safwat-property-media");
const params = new URLSearchParams(location.search);
const selection = params.get("property");
const fromAdmin = params.get("from") === "admin";
if (fromAdmin) {
  const adminUrl = "../../ads-dashboard/properties/#listing-library";
  get("back").href = adminUrl;
  const propertyNav = get("site-property-nav");
  propertyNav.href = adminUrl;
  propertyNav.querySelector("span").textContent = "إدارة العقارات";
  propertyNav.removeAttribute("aria-current");
  get("back").textContent = "‹ إدارة العقارات";
}
const content = get("content");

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
  for (const value of [row.kind,row.area,row.price].filter(Boolean)) group.append(element("span",value,"chip"));
  return group;
}
function cover(row) {
  const image = media("img",row.cover,row.title);
  image.className = "cover";
  return image;
}
function adminActions(row) {
  const actions = element("div","","actions");
  if (fromAdmin) actions.append(
    link("تعديل","../../ads-dashboard/properties/?edit=" + encodeURIComponent(row.slug)),
    link("حذف العرض","../../ads-dashboard/properties/?delete=" + encodeURIComponent(row.slug)));
  return actions;
}
function showCard(row) {
  const card = element("article","","card");
  const url = "?property=" + encodeURIComponent(row.slug) + (fromAdmin ? "&from=admin" : "");
  if (row.cover) card.append(cover(row));
  const body = element("div","","card-body");
  const details = element("a","عرض الصور والتفاصيل","card-link");
  details.href = url;
  body.append(element("p",row.location,"location"),element("h2",row.title),chips(row),details);
  if (fromAdmin) body.append(adminActions(row));
  card.append(body);
  content.append(card);
}
function showDetails(row) {
  document.title = row.title + " | صفوة الإنجاز";
  get("title").textContent = row.title;
  if (!fromAdmin) get("back").href = "./";
  if (!fromAdmin) get("back").textContent = "‹ العروض العقارية";
  const intro = element("article","","card");
  if (row.cover) intro.append(cover(row));
  const introBody = element("div","","card-body");
  introBody.append(element("p",row.location,"location"),chips(row));
  if (row.reference) introBody.append(element("p","مرجع العرض: " + row.reference,"location"));
  if (row.license) introBody.append(element("p","ترخيص الإعلان العقاري: " + row.license,"location"));
  const actions = element("div","","actions");
  actions.append(link("اتصال","tel:+966551204411"),link("واتساب","https://wa.me/966551204411?text="+encodeURIComponent(row.inquiry || "السلام عليكم، أود الاستفسار عن " + row.title)));
  if (/^https:\/\//i.test(row.map_url)) actions.append(link("الموقع على الخريطة",row.map_url));
  introBody.append(actions);
  if (fromAdmin) introBody.append(adminActions(row));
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

async function init() {
  let query = client.from("safwat_property_listings").select("*").eq("published",true);
  if (selection) query = query.eq("slug",selection).limit(1);
  else query = query.order("updated_at",{ascending:false}).limit(60);
  const {data,error} = await query;
  if (error) { get("status").textContent = "تعذر تحميل العروض الآن."; return; }
  if (!data.length) { get("status").textContent = selection ? "هذا العرض غير متاح." : "لا توجد عروض جديدة منشورة حاليًا."; return; }
  get("status").hidden = true;
  if (selection) showDetails(data[0]);
  else { content.className = "list"; data.forEach(showCard); }
}
init().catch(() => { get("status").textContent = "تعذر تحميل العروض الآن."; });
