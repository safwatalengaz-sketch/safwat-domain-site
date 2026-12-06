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
