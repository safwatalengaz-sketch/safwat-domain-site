const cookie = "__Host-safwat-stage";
const login = "/__staging/login";
const ttl = 8 * 60 * 60;
const encode = new TextEncoder();
const secret = value => /^[0-9a-f]{64}$/.test(value ?? "");
const headers = {
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "same-origin",
  "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'",
};
const reply = (body, status, extra = {}) => new Response(body, {status, headers:{...headers,...extra}});
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,"0")).join("");
function target(value) {
  if (!value || value.length > 2048 || !/^\/(?!\/)/.test(value) || /[\\\x00-\x20]/.test(value)) return "/";
  return new URL(value,"https://staging.invalid").origin === "https://staging.invalid" ? value : "/";
}
function form(next, status=200) {
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const callback = `const fragment = location.hash;
if (new URLSearchParams(fragment.slice(1)).has("access_token")) {
  const form = document.querySelector("form");
  const button = form.querySelector("button");
  const status = document.querySelector("[role=status]");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = "";
    try {
      const result = await fetch(form.action, {
        method:"POST", body:new URLSearchParams(new FormData(form)),
        headers:{"X-Staging-Callback":"1"},
      });
      if (result.status === 204) {
        history.replaceState(null, "", location.pathname + location.search);
        location.replace("/ads-dashboard/" + fragment);
        return;
      }
      status.textContent = result.status === 429 ? "حاول مرة أخرى بعد دقيقة." : "تعذر فتح النسخة التجريبية.";
    } catch {
      status.textContent = "تعذر الاتصال. حاول مرة أخرى.";
    } finally {
      button.disabled = false;
    }
  });
}`;
  const html = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>صفوة الإنجاز | نسخة الاختبار</title><main><h1>صفوة الإنجاز | نسخة الاختبار</h1><form method="post" action="${login}"><input type="hidden" name="next" value="${next.replace(/[&<>"']/g,char=>"&#"+char.charCodeAt(0)+";")}"><label>رمز دخول نسخة الاختبار <input name="code" type="password" autocomplete="current-password" maxlength="64" required></label> <button>دخول</button></form></main></html>`;
  return reply(html + `<p role="status"></p><script nonce="${nonce}">${callback}</script>`,status,{
    "content-type":"text/html; charset=utf-8",
    "content-security-policy":headers["content-security-policy"]+"; connect-src 'self'; script-src 'nonce-"+nonce+"'",
  });
}
async function signingKey(value) {
  return crypto.subtle.importKey("raw",encode.encode(value),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
export async function sessionGate(request, env, url) {
  if (!secret(env.STAGING_GATE_HASH) || !secret(env.STAGING_SESSION_KEY) || !env.STAGING_LOGIN_LIMIT) return reply(null,503);
  const now = Math.floor(Date.now()/1000);
  if (url.pathname === login) {
    if (request.method === "GET") return form(target(url.searchParams.get("next")));
    if (request.method !== "POST") return reply(null,405);
    if (request.headers.get("origin") !== url.origin || request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return reply(null,403);
    if (!(await env.STAGING_LOGIN_LIMIT.limit({key:request.headers.get("CF-Connecting-IP") || "unknown"})).success) return reply(null,429,{"retry-after":"60"});
    const reader = request.body?.getReader();
    if (!reader) return reply(null,400);
    let body = "";
    const decoder = new TextDecoder();
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      if (body.length + value.byteLength > 4096) { await reader.cancel(); return reply(null,413); }
      body += decoder.decode(value,{stream:true});
    }
    const fields = new URLSearchParams(body + decoder.decode());
    const next = target(fields.get("next"));
    const code = fields.get("code");
    if (!secret(code)) return form(next,401);
    const digest = await crypto.subtle.digest("SHA-256",encode.encode(code));
    const expected = Uint8Array.from(env.STAGING_GATE_HASH.match(/../g), value => parseInt(value,16));
    const comparisonKey = await signingKey(env.STAGING_SESSION_KEY);
    const expectedSignature = await crypto.subtle.sign("HMAC",comparisonKey,expected);
    if (!await crypto.subtle.verify("HMAC",comparisonKey,expectedSignature,digest)) return form(next,401);
    const payload = String(now+ttl)+"."+hex(crypto.getRandomValues(new Uint8Array(16)));
    const signature = hex(await crypto.subtle.sign("HMAC",comparisonKey,encode.encode(url.origin+"|"+payload)));
    const sessionCookie = `${cookie}=${payload}.${signature}; Path=/; Max-Age=${ttl}; Secure; HttpOnly; SameSite=Lax`;
    if (request.headers.get("X-Staging-Callback") === "1") return reply(null,204,{"set-cookie":sessionCookie});
    return reply(null,303,{location:next,"set-cookie":sessionCookie});
  }
  const value = request.headers.get("cookie")?.split(/;\s*/).find(part=>part.startsWith(cookie+"="))?.slice(cookie.length+1);
  const match = /^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(value ?? "");
  if (match && Number(match[1]) > now && Number(match[1]) <= now+ttl) {
    const sig = Uint8Array.from(match[3].match(/../g), part=>parseInt(part,16));
    if (await crypto.subtle.verify("HMAC",await signingKey(env.STAGING_SESSION_KEY),sig,encode.encode(url.origin+"|"+match[1]+"."+match[2]))) return null;
  }
  if (request.method === "GET" && request.headers.get("sec-fetch-mode") === "navigate") return reply(null,303,{location:login+"?next="+encodeURIComponent(url.pathname+url.search)});
  return reply(null,403);
}
