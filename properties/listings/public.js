"use strict";

const get = id => document.getElementById(id);
const client = window.supabase.createClient(SAFWAT_CONFIG.url,SAFWAT_CONFIG.publishableKey,{
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
const bucket = client.storage.from("safwat-property-media");
const selection = new URLSearchParams(location.search).get("property");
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

function showCard(row) {
  const card = element("article","","card");
  const url = "?property=" + encodeURIComponent(row.slug);
  if (row.cover) card.append(media("img",row.cover,row.title));
  card.append(element("h2",row.title),element("p",[row.kind,row.location,row.area,row.price].filter(Boolean).join(" · ")),link("تفاصيل العقار",url));
  content.append(card);
}
function showDetails(row) {
  document.title = row.title + " | صفوة الإنجاز";
  get("title").textContent = row.title;
  const article = element("article","","card");
  if (row.cover) article.append(media("img",row.cover,row.title));
  article.append(element("p",[row.kind,row.location,row.area,row.price].filter(Boolean).join(" · ")));
  if (row.reference) article.append(element("p","مرجع العرض: " + row.reference));
  if (row.license) article.append(element("p","ترخيص الإعلان العقاري: " + row.license));
  article.append(element("p",row.description,"description"));
  if (row.features) {
    const list = element("ul");
    for (const item of row.features.split("\n").map(line => line.trim()).filter(Boolean)) list.append(element("li",item));
    article.append(element("h2","المواصفات"),list);
  }
  for (const [title,files,type] of [["معرض الصور",row.photos,"img"],["جولة الفيديو",row.videos,"video"]]) {
    if (!files.length) continue;
    const gallery = element("div","","gallery");
    files.forEach((path,index) => gallery.append(media(type,path,row.title + " " + (index + 1))));
    article.append(element("h2",title),gallery);
  }
  const actions = element("div","","bar");
  actions.append(link("اتصال","tel:+966551204411"),link("واتساب","https://wa.me/966551204411?text="+encodeURIComponent(row.inquiry || "السلام عليكم، أود الاستفسار عن " + row.title)));
  if (/^https:\/\//i.test(row.map_url)) actions.append(link("الموقع على الخريطة",row.map_url));
  article.append(actions);
  content.append(article);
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
