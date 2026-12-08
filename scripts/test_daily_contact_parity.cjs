const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('ads-dashboard/app.js','utf8');
new vm.Script(source); // full script parse
const start=source.indexOf('function dailyContactKey(');
const end=source.indexOf('async function renderContactHistory(',start);
assert.ok(start>=0&&end>start);
const ctx=vm.createContext({});
vm.runInContext(source.slice(start,end),ctx);
const entry={day:'2026-12-05',campaign_id:'campaign',payload:{account_id:'account'}};
const base={source:'tiktok',day:entry.day,campaign_id:entry.campaign_id,account_id:'account',import_mode:'MANUAL_IMPORT',platform_landing_page_views:0,platform_whatsapp_conversions:2,platform_phone_conversions:null};
function result(rows,e=entry,s='tiktok'){
  return JSON.parse(JSON.stringify(ctx.dailyAttributedMetrics(s,e,ctx.indexDailyContacts(s,rows))));
}
const vals=x=>x.map(y=>y[1]);
test('exact match preserves explicit zero and null',()=>assert.deepEqual(vals(result([base])),[0,2,null]));
test('manual provenance distinct from automatic',()=>{assert.match(result([base])[0][0],/يدوي/); assert.match(result([{...base,import_mode:'AUTOMATIC'}])[0][0],/تلقائي/);});
for(const [key,value] of [['account_id','other'],['day','2026-12-04'],['campaign_id','other'],['source','google']])test('reject mismatch '+key,()=>assert.deepEqual(vals(result([{...base,[key]:value}])),[null,null,null]));
test('reject duplicate key',()=>assert.deepEqual(vals(result([base,{...base,platform_landing_page_views:12}])),[null,null,null]));
test('reject missing account',()=>assert.deepEqual(vals(result([base],{...entry,payload:{}})),[null,null,null]));
test('reject strings, negative and nonfinite',()=>assert.deepEqual(vals(result([{...base,platform_landing_page_views:'0',platform_whatsapp_conversions:-1,platform_phone_conversions:Infinity}])),[null,null,null]));
test('TikTok report LPV fallback is separate and cannot infer contacts',()=>{const x=result([], {...entry,payload:{...entry.payload,landing_page_views:8,conversions:10}});assert.deepEqual(vals(x),[8,null,null]);assert.match(x[0][0],/تقرير TikTok/);});
test('Google generic LPV not relabeled as attributed',()=>assert.deepEqual(vals(result([],{...entry,payload:{...entry.payload,landing_page_views:8}},'google')),[null,null,null]));
test('campaign fallback labeled separately; contact takes precedence',()=>{const e={...entry,payload:{...entry.payload,platform_phone_conversions:3,platform_landing_page_views:8}};const x=result([base],e);assert.deepEqual(vals(x),[0,2,3]);assert.match(x[2][0],/تقرير الحملة/);});
test('failed contact read does not invent values',()=>assert.deepEqual(vals(result(null)),[null,null,null]));

const freshStart=source.indexOf('function automaticReportFreshness(');
const freshEnd=source.indexOf('async function renderCurrentReport(',freshStart);
assert.ok(freshStart>=0&&freshEnd>freshStart);
vm.runInContext(source.slice(freshStart,freshEnd),ctx);
const now=Date.parse('2026-12-08T21:54:10Z'); // Dec 9, 00:54 Riyadh
const autoRun={source:'google',mode:'AUTOMATIC',state:'OK',synced_at:'2026-12-08T05:18:25Z',coverage_through:'2026-12-07'};
const staleRun={...autoRun,synced_at:'2026-12-06T10:40:00Z',coverage_through:'2026-12-05'};
const fresh=(rows,t=now)=>ctx.automaticReportFreshness(rows,t);
test('fresh daily run before next morning schedule is not falsely stale',()=>assert.equal(fresh([autoRun]).warning,''));
test('missing or stale automation never hidden by manual success',()=>{
 const manual={...autoRun,mode:'MANUAL_IMPORT'};
 assert.match(fresh([manual]).warning,/لا يوجد/);
 assert.match(fresh([staleRun,manual]).warning,/متأخر/);
});
test('recent OK with old coverage is stale',()=>assert.match(fresh([{...autoRun,coverage_through:'2026-12-05'}]).warning,/متأخر/));
test('old successful run is stale even with recent coverage',()=>assert.match(fresh([{...staleRun,coverage_through:'2026-12-07'}]).warning,/متأخر/));
test('failed or skipped run is not successful evidence',()=>assert.match(fresh([{...autoRun,state:'FAILED'}]).warning,/لا يوجد/));
test('invalid, future or normalized coverage does not certify freshness',()=>{
 for(const coverage_through of [null,'2026-02-30','2026-12-10'])assert.match(fresh([{...autoRun,coverage_through}]).warning,/تعذّر/);
 assert.match(fresh([{...autoRun,synced_at:'2026-12-10T00:00:00Z'}]).warning,/تعذّر/);
});
test('latest automatic success selected independently of run order',()=>assert.equal(fresh([staleRun,autoRun]).latest.synced_at,autoRun.synced_at));
