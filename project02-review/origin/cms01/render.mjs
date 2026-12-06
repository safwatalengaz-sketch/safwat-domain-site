export const reserved = new Set(["mb-254","mb-246","king-fahd-building","ranouna-200","listings","index","media","preview"]);
const escapeMap = {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"};
export const escape = value => String(value??"").replace(/[&<>"']/g,c=>escapeMap[c]);
const https = url => {
  try { const parsed=new URL(url); return parsed.protocol==="https:" && !parsed.username && !parsed.password ? parsed.href : ""; }
  catch { return ""; }
};
export const landingPath = slug=>"/properties/"+encodeURIComponent(slug)+"/";
export const mediaFiles = row=>[row.cover,...(row.photos??[]),...(row.videos??[]),...(row.posters??[])].filter(Boolean);
const mediaFor=(row,path)=>landingPath(row.slug)+"media/"+encodeURIComponent(path.split("/").at(-1));
const isPublished=row=>row?.published===true && row.cover && row.license && row.description && !reserved.has(row.slug);
export function publishedRows(rows,kind) {
  return [...new Map(rows.filter(row=>isPublished(row)&&(!kind||row.kind===kind)).map(row=>[row.slug,row])).values()];
}
export function detail(row,{media=path=>mediaFor(row,path),preview=false}={}) {
  const d=row.details??{};
  const values=[row.kind,{sale:"بيع",rent:"إيجار"}[row.transaction_type],{available:"متاح",reserved:"محجوز",unavailable:"غير متاح"}[d.availability],row.price,d.negotiable?"قابل للتفاوض":"",row.area,
    d.land_area?"أرض "+d.land_area+" م²":"",d.built_area?"بناء "+d.built_area+" م²":"",d.rooms?d.rooms+" غرف":"",d.bathrooms?d.bathrooms+" دورات مياه":"",
    row.transaction_type==="rent"?{daily:"يومي",monthly:"شهري",yearly:"سنوي"}[d.rental_period]:""];
  const img=(src,label,cls)=>'<img class="'+cls+'" src="'+escape(src)+'" alt="'+escape(label)+'">';
  const cover=row.cover?img(media(row.cover),row.title,"cover"):"";
  const gallery=(row.photos??[]).map((path,i)=>'<a class="gallery-item" href="'+escape(media(path))+'" aria-label="فتح صورة '+(i+1)+'">'+img(media(path),row.title+" · "+(i+1),"")+'</a>').join("");
  const vids=(row.videos??[]).map(path=>{
    const meta=row.video_details?.[path]??{};
    return '<figure><video controls playsinline preload="none" src="'+escape(media(path))+'"'+(meta.poster?' poster="'+escape(media(meta.poster))+'"':'')+'></video><figcaption>'+escape(meta.title||"جولة في العقار")+'</figcaption></figure>';
  }).join("");
  const units=(Array.isArray(d.units)?d.units:[]).map(u=>'<section class="property-section"><h2>'+escape(u.title)+'</h2><p>'+escape(u.area)+' '+escape(u.availability)+'</p><p class="description">'+escape(u.description)+'</p><p class="description">'+escape(u.specifications)+'</p></section>').join("");
  const features=String(row.features??"").split(/\r?\n/).filter(s=>s.trim()).map(s=>"<li>"+escape(s)+"</li>").join("");
  return cover+(gallery?'<section class="property-section"><h2>معرض الصور</h2><div class="gallery cms-gallery">'+gallery+'</div></section>':"")+
    '<article class="property-section"><p class="location">'+escape([d.district,d.city].filter(Boolean).join("، ")||row.location)+'</p><h1>'+escape(row.title)+'</h1><p>'+escape(row.reference)+'</p><div class="chips">'+values.filter(Boolean).map(x=>'<span class="chip">'+escape(x)+'</span>').join("")+'</div><h2>وصف العقار</h2><p class="description">'+escape(row.description)+'</p>'+(features?'<h2>المواصفات</h2><ul>'+features+'</ul>':"")+'</article>'+units+
    (vids?'<section class="property-section"><h2>شاهد العقار بالفيديو</h2><div class="cms-videos">'+vids+'</div></section>':"")+
    '<section class="property-section"><h2>موقع العقار</h2><p>'+escape(row.location)+'</p>'+
    (!preview&&https(row.map_url)?'<a href="'+escape(https(row.map_url))+'">الموقع على الخريطة</a>':"")+
    (row.license?'<p>ترخيص الإعلان العقاري: '+escape(row.license)+'</p>':"")+'</section>';
}

export function landing(row,origin) {
  const url=new URL(landingPath(row.slug),origin).href;
  const cover=new URL(mediaFor(row,row.cover),origin).href;
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(row.title)+' | صفوة الإنجاز</title><meta name="description" content="'+escape(row.description)+'"><link rel="canonical" href="'+url+'"><meta property="og:type" content="website"><meta property="og:title" content="'+escape(row.title)+'"><meta property="og:description" content="'+escape(row.description)+'"><meta property="og:url" content="'+url+'"><meta property="og:image" content="'+cover+'"><meta property="og:site_name" content="صفوة الإنجاز"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+escape(row.title)+'"><meta name="twitter:description" content="'+escape(row.description)+'"><meta name="twitter:image" content="'+cover+'"><link rel="icon" type="image/png" href="https://safwatalengaz.com/brand/pwa-61/favicon.png"><link rel="stylesheet" href="/properties/listings/listings.css"><link rel="stylesheet" href="/cms01/public.css"><link rel="stylesheet" href="/cms01/flutter-platform-view.css"><base href="/"><script src="/marketing-config.js"></script><script src="/marketing.js"></script><script src="/cms01-bootstrap.js" async></script></head><body><noscript><header class="site-header"><a class="brand" href="/"><strong>صفوة الإنجاز العقارية</strong></a><a href="/properties/listings/">‹ العروض العقارية</a></header><main class="cms-detail">'+detail(row)+'<a href="/privacy/">الخصوصية والقياس</a></main></noscript></body></html>';
}
