"use strict";
const byId = id => document.getElementById(id);
const client = window.supabase.createClient(SAFWAT_CONFIG.url, SAFWAT_CONFIG.publishableKey, {
  auth: { storage: {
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

function showMode(next) {
  mode = next;
  form.hidden = next === "phone";
  byId("phone-notice").hidden = next !== "phone";
  byId("choices").hidden = next === "update";
  byId("email-field").hidden = email.disabled = next === "update";
  byId("password-field").hidden = password.disabled = next === "reset";
  password.autocomplete = next === "login" ? "current-password" : "new-password";
  password.minLength = next === "login" ? 0 : 8;
  password.value = "";
  byId("submit").textContent = modes[next] ?? "";
  status.textContent = "";
}

async function openAccount() {
  const { data, error } = await client.rpc("safwat_customer_profile").single();
  if (error || !data) {
    status.textContent = "تعذّر فتح الملف. تحقق من بريدك ثم جرّب تسجيل الدخول مرة أخرى.";
    return;
  }
  if (["OWNER_ADMIN", "DASHBOARD_VIEWER"].includes(data.account_role)) {
    location.replace("/ads-dashboard/");
    return;
  }
  form.hidden = byId("choices").hidden = byId("phone-notice").hidden = true;
  byId("identity").textContent = data.verified_email ?? data.verified_phone;
  byId("profile").hidden = false;
  status.textContent = "";
}

document.querySelectorAll("[data-mode]").forEach(button => {
  button.onclick = () => showMode(button.dataset.mode);
});
form.onsubmit = async event => {
  event.preventDefault();
  const action = mode;
  const address = email.value.trim();
  const secret = password.value;
  byId("submit").disabled = true;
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
    byId("submit").disabled = false;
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
client.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && session && recoveryLink)) {
    showMode("update");
  } else if (event === "INITIAL_SESSION" && callbackError) {
    status.textContent = "رابط التحقق أو الاستعادة غير صالح أو انتهت مدته.";
  } else if (event === "INITIAL_SESSION" && session) {
    void openAccount();
  }
});
