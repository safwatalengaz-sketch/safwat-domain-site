"use strict";
const byId = id => document.getElementById(id);
const isStagingSignupCallback = SAFWAT_CONFIG.staging === true && new URLSearchParams(location.hash.slice(1)).get("type") === "signup";
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {
  auth: { ...(isStagingSignupCallback ? { storageKey: "safwat-staging-confirmation", persistSession: false } : {}), storage: {
    getItem: key => sessionStorage.getItem(key) ?? localStorage.getItem(key),
    setItem(key, value) {
      const persistent = localStorage.getItem(key) !== null;
      (persistent ? sessionStorage : localStorage).removeItem(key);
      (persistent ? localStorage : sessionStorage).setItem(key, value);
    },
    removeItem(key) {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    }
  } }
});
const callback = new URL("/account/", location.origin).href;
const modes = {
  login: "تسجيل الدخول",
  signup: "إنشاء حساب",
  reset: "إرسال رابط الاستعادة",
  update: "حفظ كلمة المرور"
};
let mode = "login";
const status = byId("status");
const form = byId("credentials");
const email = byId("email");
const password = byId("password");
const mobileForm = byId("mobile-credentials");
const mobile = byId("mobile");
const code = byId("code");
let phoneEnabled = false;
let pendingPhone = "";
let opening = false;
let accountOpened = false;
let operationInProgress = false;

function normalizeSaudiMobile(value) {
  const digits = value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16))
    .replace(/[^\S\r\n]|[().-]/g, "");
  const match = digits.match(/^(?:\+966|00966|966|0)?(5[0-9]{8})$/);
  return match ? "+966" + match[1] : "";
}

function renderPhone() {
  mobileForm.hidden = accountOpened || mode !== "phone" || !phoneEnabled;
  byId("phone-notice").hidden = accountOpened || mode !== "phone" || phoneEnabled;
  byId("code-field").hidden = code.disabled = !pendingPhone;
  mobile.readOnly = Boolean(pendingPhone);
  byId("change-mobile").hidden = !pendingPhone;
  byId("mobile-submit").textContent = pendingPhone ? "تحقق من الرمز" : "إرسال رمز التحقق";
}

async function refreshPhoneAvailability() {
  try {
    const response = await fetch(SAFWAT_CONFIG.url + "/auth/v1/settings", {
      headers: { apikey: SAFWAT_CONFIG.publishableKey }, cache: "no-store"
    });
    phoneEnabled = response.ok && (await response.json()).external?.phone === true;
  } catch {
    phoneEnabled = false;
  }
  renderPhone();
}

byId("change-mobile").onclick = () => {
  pendingPhone = "";
  code.value = "";
  renderPhone();
};
mobileForm.onsubmit = async event => {
  event.preventDefault();
  if (!phoneEnabled || operationInProgress) return;
  const number = pendingPhone || normalizeSaudiMobile(mobile.value);
  if (!number) {
    status.textContent = "أدخل رقم جوال سعودي بصيغة صحيحة مثل 05XXXXXXXX.";
    return;
  }
  operationInProgress = byId("mobile-submit").disabled = true;
  status.textContent = pendingPhone ? "جارٍ التحقق من الرمز…" : "جارٍ طلب رمز التحقق…";
  try {
    if (!pendingPhone) {
      const { error } = await client.auth.signInWithOtp({ phone: number });
      if (error) throw error;
      pendingPhone = number;
      status.textContent = "أدخل رمز التحقق الذي يصلك على جوالك.";
      renderPhone();
      code.focus();
    } else {
      const { data, error } = await client.auth.verifyOtp({ phone: number, token: code.value, type: "sms" });
      if (error || !data.session) throw error ?? new Error("Unverified session");
      await openAccount();
    }
  } catch {
    status.textContent = pendingPhone
      ? "تعذّر التحقق. تأكد من الرمز أو غيّر رقم الجوال لطلب رمز جديد."
      : "تعذّر إرسال الرمز. حاول مرة أخرى أو استخدم البريد الإلكتروني.";
  } finally {
    code.value = "";
    operationInProgress = byId("mobile-submit").disabled = false;
  }
};

function showMode(next) {
  mode = next;
  form.hidden = next === "phone";
  renderPhone();
  byId("choices").hidden = next === "update";
  byId("choices").querySelectorAll("button[data-mode]").forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.mode === next));
  });
  byId("email-field").hidden = email.disabled = next === "update";
  byId("password-field").hidden = password.disabled = next === "reset";
  password.autocomplete = next === "login" ? "current-password" : "new-password";
  password.minLength = next === "login" ? 0 : 8;
  password.value = "";
  byId("submit").textContent = modes[next] ?? "";
  status.textContent = "";
}

async function openAccount() {
  if (opening) return;
  opening = true;
  let data, error;
  try {
    ({ data, error } = await client.rpc("safwat_customer_profile").single());
  } catch {
    error = true;
  } finally {
    opening = false;
  }
  if (error || !data) {
    status.textContent = "تعذّر فتح الملف. تحقق من بريدك ثم جرّب تسجيل الدخول مرة أخرى.";
    return;
  }
  if (["OWNER_ADMIN", "DASHBOARD_VIEWER"].includes(data.account_role)) {
    location.replace("/ads-dashboard/");
    return;
  }
  accountOpened = true;
  form.hidden = mobileForm.hidden = byId("choices").hidden = byId("phone-notice").hidden = true;
  byId("identity").textContent = data.verified_email ?? data.verified_phone;
  byId("profile").hidden = false;
  status.textContent = "";
}

document.querySelectorAll("[data-mode]").forEach(button => {
  button.onclick = () => { if (!operationInProgress) showMode(button.dataset.mode); };
});
form.onsubmit = async event => {
  event.preventDefault();
  if (operationInProgress) return;
  operationInProgress = true;
  const action = mode;
  const address = email.value.trim();
  const secret = password.value;
  byId("submit").disabled = true;
  status.textContent = "جارٍ إكمال الطلب…";
  try {
    if (action === "login") {
      const { error } = await client.auth.signInWithPassword({ email: address, password: secret });
      if (error) throw error;
      await openAccount();
    } else if (action === "signup") {
      const { data, error } = await client.auth.signUp({ email: address, password: secret,
        options: { emailRedirectTo: callback } });
      if (error) throw error;
      if (data.session) await openAccount();
      else status.textContent = "راجع بريدك لتأكيد الحساب إذا وصلك رابط التحقق.";
    } else if (action === "reset") {
      const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo: callback });
      if (error) throw error;
      status.textContent = "إذا كان البريد مرتبطًا بحساب، راجع صندوق الوارد لرابط الاستعادة.";
    } else if (action === "update") {
      const { error } = await client.auth.updateUser({ password: secret });
      if (error) throw error;
      await openAccount();
    }
  } catch {
    status.textContent = "تعذّر إكمال العملية. راجع البيانات أو حاول مرة أخرى.";
  } finally {
    password.value = "";
    operationInProgress = byId("submit").disabled = false;
  }
};

byId("logout").onclick = async () => {
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) status.textContent = "تعذّر تسجيل الخروج. حاول مرة أخرى.";
  else location.replace(callback);
};

const params = new URLSearchParams(location.hash.slice(1));
const recoveryLink = params.get("type") === "recovery";
const callbackError = params.has("error") || new URLSearchParams(location.search).has("error");
showMode("login");
void refreshPhoneAvailability();
client.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && session && recoveryLink)) {
    showMode("update");
  } else if (event === "INITIAL_SESSION" && callbackError) {
    status.textContent = "رابط التحقق أو الاستعادة غير صالح أو انتهت مدته.";
  } else if (event === "INITIAL_SESSION" && session) {
    void openAccount();
  }
});
