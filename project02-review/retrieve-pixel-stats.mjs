import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const [provider, from, through, output] = process.argv.slice(2);
const validDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day ?? '') &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
if (!['snapchat', 'tiktok'].includes(provider) || !validDay(from) || !validDay(through) ||
    from > through || !output) {
  console.error('Usage: node retrieve-pixel-stats.mjs snapchat|tiktok YYYY-MM-DD YYYY-MM-DD evidence.json');
  process.exit(2);
}

const snapchat = provider === 'snapchat';
const tokenName = snapchat ? 'SAFWAT_SNAPCHAT_MARKETING_ACCESS_TOKEN' : 'SAFWAT_TIKTOK_MARKETING_ACCESS_TOKEN';
const token = process.env[tokenName];
const accountId = snapchat ? '1a861c67-67d9-46bc-911c-9f7f9b6bc478' : '7315465202262687745';
const pixelId = snapchat ? '070d7c58-8d60-4a03-a0a8-99455901ea3b' : 'DC0EMQ3C77U1013HCR2G';
const domain = 'safwatalengaz.com';
const end = new Date(Date.parse(through) + 86400000).toISOString().slice(0, 10);
const url = snapchat
  ? new URL(`https://adsapi.snapchat.com/v1/pixels/${pixelId}/stats`)
  : new URL('https://business-api.tiktok.com/open_api/v1.3/pixel/event/stats/');
url.search = new URLSearchParams(snapchat ? {
  start_time: `${from}T00:00:00+03:00`, end_time: `${end}T00:00:00+03:00`,
  granularity: 'DAY', domain, fields: 'event_type',
} : {
  advertiser_id: accountId, pixel_ids: JSON.stringify([pixelId]),
  date_range: JSON.stringify({ start_date: from, end_date: through }),
});

try {
  const headers = token ? (snapchat ? { Authorization: `Bearer ${token}` } : { 'Access-Token': token }) : {};
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(20000) });
  const raw = await response.text();
  const body = response.headers.get('content-type')?.includes('json') ? JSON.parse(raw) : null;
  const code = snapchat ? body?.request_status ?? body?.error_code : body?.code;
  const requestId = body?.request_id;
  console.log(JSON.stringify({ provider, authenticated: Boolean(token), status: response.status, code, requestId }));
  if (!token || !response.ok || (snapchat ? code !== 'SUCCESS' : code !== 0)) {
    if (!token) console.error(`Missing credential in execution environment: ${tokenName}`);
    process.exitCode = 1;
  } else {
    await writeFile(output, JSON.stringify({
      provider, accountId, pixelId, from, through,
      reportTimezone: 'UTC+03:00', domain: snapchat ? domain : null,
      retrievedAt: new Date().toISOString(),
      sourceFingerprint: createHash('sha256').update(raw).digest('hex'), response: body,
    }, null, 2) + '\n', { flag: 'wx' });
  }
} catch (error) {
  console.error(`${provider}: ${error.name} (${error.cause?.code ?? error.code ?? 'request or response failure'})`);
  process.exitCode = 1;
}
