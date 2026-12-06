const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'marketing.js'), 'utf8');
function fixture(preference = 'allow-analytics-v1') {
  let now = 1_800_000_000_000;
  let id = 0;
  const batches = [];
  const timers = [];
  const videos = [];
  const storage = (entries = []) => {
    const map = new Map(entries);
    return {getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key)};
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const browser = {
    URL, Date: Clock, console: {warn() {}},
    safwatMarketingConfig: {googleAnalyticsId: 'G-TEST'},
    location: {href: 'https://safwatalengaz.com/?safwat_measurement_qa=1', reload() {}},
    document: {
      referrer: '', baseURI: 'https://safwatalengaz.com/',
      hidden: false, querySelectorAll: () => videos,
      createElement: () => ({remove() {}}), head: {append() {}}
    },
    localStorage: storage([['safwat-snap-marketing-v1', preference]]),
    sessionStorage: storage(),
    navigator: {}, crypto: {randomUUID: () => 'local-test-' + (++id)},
    addEventListener() {}, setTimeout() {}, setInterval: fn => timers.push(fn),
    fetch: (_url, options) => { batches.push(JSON.parse(options.body)); return Promise.resolve({ok: true}); }
  };
  browser.window = browser;
  vm.runInContext(source, vm.createContext(browser));
  return {batches, videos, tick: () => timers.forEach(fn => fn()), expire: () => {now += 1_800_001;}, marketing: browser.safwatMarketing};
}

const names = batch => batch.map(event => event.event_type);

test('initial route emits exactly one landing and subsequent route reuses session', () => {
  const f = fixture();
  f.marketing.page('/properties');
  assert.deepEqual(names(f.batches[0]), ['landing_page_view','website_page_view','property_page_view','property_details_view']);
  f.marketing.page('/apartments');
  assert.deepEqual(names(f.batches[1]), ['website_page_view']);
  assert.equal(f.batches[1][0].session_id, f.batches[0][0].session_id);
});

test('video after inactivity starts a new session with one landing in the same batch', () => {
  const f = fixture();
  f.marketing.page('/properties');
  f.expire();
  f.videos.push({paused: false, currentTime: 1});
  f.tick();
  assert.deepEqual(names(f.batches[1]), ['landing_page_view','video_play']);
  assert.notEqual(f.batches[1][0].session_id, f.batches[0][0].session_id);
  assert.equal(f.batches[1][0].session_id, f.batches[1][1].session_id);
  assert.equal(f.batches[1][0].landing_path, f.batches[1][1].page_path);
  f.marketing.page('/apartments');
  f.marketing.page('/works');
  assert.equal(f.batches.slice(1).flat().filter(e => e.event_type === 'landing_page_view').length, 1);
  assert.equal(f.batches.slice(1).flat().every(e => e.session_id === f.batches[1][0].session_id), true);
});

test('contact after inactivity starts one new landing, not one per click', () => {
  const f = fixture();
  f.marketing.page('/properties');
  f.expire();
  f.marketing.contact('phone');
  f.marketing.contact('whatsapp');
  assert.deepEqual(names(f.batches[1]), ['landing_page_view','phone_button_click']);
  assert.deepEqual(names(f.batches[2]), ['whatsapp_button_click']);
  assert.equal(f.batches[1][0].session_id, f.batches[2][0].session_id);
});

test('refusal prevents collector calls even if page, video and contact occur', () => {
  const f = fixture('deny');
  f.marketing.page('/properties');
  f.videos.push({paused: false, currentTime: 1});
  f.tick();
  f.marketing.contact('phone');
  assert.equal(f.batches.length, 0);
});

test('QA fixture only records explicitly marked and consented events', () => {
  const f = fixture();
  f.marketing.page('/properties');
  assert.ok(f.batches.flat().every(e => e.test_event_flag === true && e.consent_state === 'allow'));
});


test('all generated public marketing routes reference the exact collector content hash', () => {
  const hash = require('node:crypto').createHash('sha256')
    .update(readFileSync(join(__dirname, '..', 'marketing.js'))).digest('hex').slice(0, 12);
  const routes = [
    'index.html', 'about/index.html', 'apartments/index.html', 'buildings/index.html',
    'contact/index.html', 'privacy/index.html', 'properties/index.html',
    'properties/king-fahd-building/index.html', 'properties/mb-246/index.html',
    'properties/mb-254/index.html', 'tours/index.html', 'villas/ranouna-200/index.html',
    'works/index.html'
  ];
  for (const route of routes) {
    const html = readFileSync(join(__dirname, '..', route), 'utf8');
    assert.deepEqual([...html.matchAll(/src="marketing\.js\?v=([^"]+)"/g)].map(m => m[1]), [hash], route);
  }
});
