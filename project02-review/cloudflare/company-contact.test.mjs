import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../origin/properties/listings/public.js', import.meta.url), 'utf8');

async function render({company, property = {}, staging = true}) {
  const header = {href: 'tel:+966551204411'};
  const links = [];
  const nodes = new Map();
  function element(tag) {
    const node = {append() {}, setAttribute() {}};
    if (tag === 'a') links.push(node);
    return node;
  }
  const row = {slug:'v4-fixture', title:'عقار الاختبار', photos:[], videos:[], ...property};
  const query = {select: () => query, eq: () => query, limit: async () => ({data:[row]})};
  const client = {storage: {from: () => ({})}, from: () => query};
  const location = {search:'?property=v4-fixture', origin:'https://staging.example.com', href:'https://staging.example.com/properties/listings/?property=v4-fixture'};
  let requests = 0;
  vm.runInNewContext(source, {
    window:{supabase:{createClient:() => client}}, SAFWAT_CONFIG:{staging}, location, URL, URLSearchParams,
    history:{replaceState() {}}, AbortSignal,
    fetch:async path => { requests++; assert.equal(path,'/company-settings.json'); return {ok:!!company, json:async() => company}; },
    document:{body:{dataset:{}}, head:{append() {}}, createElement:element, querySelector:() => header,
      getElementById(id) { if (!nodes.has(id)) nodes.set(id,element('div')); return nodes.get(id); }},
  });
  await new Promise(resolve => setImmediate(resolve));
  return {requests, header:header.href, actions:links.map(link=>link.href).filter(href=>/^(tel:|https:\/\/wa\.me)/.test(href))};
}

test('company contacts propagate and property-specific contacts retain precedence', async () => {
  const company = {primary_phone:'050 000 0001', whatsapp:'+966500000002', whatsapp_message:'رسالة الشركة'};
  const defaults = await render({company});
  assert.equal(defaults.requests,1);
  assert.equal(defaults.header,'tel:+966500000001');
  assert.deepEqual(defaults.actions,['tel:+966500000001','https://wa.me/966500000002?text='+encodeURIComponent(company.whatsapp_message)]);

  const overrides = await render({company, property:{details:{phone:'+966500000003', whatsapp:'0500000004'}, inquiry:'رسالة العقار'}});
  assert.equal(overrides.header,'tel:+966500000001');
  assert.deepEqual(overrides.actions,['tel:+966500000003','https://wa.me/966500000004?text='+encodeURIComponent('رسالة العقار')]);
});

test('unavailable settings and invalid numbers preserve safe legacy destinations', async () => {
  for (const company of [null,{primary_phone:'javascript:12345678', whatsapp:'0'}]) {
    const {header, actions} = await render({company});
    assert.equal(header,'tel:+966551204411');
    assert.deepEqual(actions,['tel:+966551204411','https://wa.me/966551204411?text='+encodeURIComponent('السلام عليكم، أود الاستفسار عن عقار الاختبار')]);
  }
  assert.equal((await render({company:{}, staging:false})).requests,0);
});
