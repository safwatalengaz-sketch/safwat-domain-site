(() => {
  const onContact = () => /^\/contact\/?$/.test(location.pathname);
  const link = document.createElement("a");
  link.className = "contact-admin-link";
  link.href = "/ads-dashboard/";
  link.textContent = "لوحة الإدارة";
  const load = src => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    Object.assign(script, {src, onload: resolve, onerror: reject});
    document.head.append(script);
  });
  const permissions = new Set(["properties.read","advertising.read","measurement.read","overview.read","settings.read"]);
  let client;
  async function allowed() {
    try {
      client ??= Promise.all([load("/ads-dashboard/config.js"),load("/ads-dashboard/supabase-2.89.0.js")])
        .then(() => {
          const {url, publishableKey} = window.WEB031_CONFIG;
          return window.supabase.createClient(url, publishableKey, {auth: {detectSessionInUrl: false}});
        }).catch(error => { client = undefined; throw error; });
      const api = await client;
      const identity = await api.auth.getUser();
      if (identity.error || !identity.data.user) return false;
      const role = await api.rpc("safwat_v2_access_role");
      if (!role.error && role.data === "OWNER_ADMIN") return true;
      const grants = await api.rpc("safwat_staff_effective_permissions");
      return !grants.error && Array.isArray(grants.data) && grants.data.some(permission => permissions.has(permission));
    } catch {
      return false;
    }
  }
  let revision = 0;
  let previous;
  async function sync() {
    const current = ++revision;
    if (!onContact()) { link.remove(); return; }
    const permitted = await allowed();
    if (current !== revision || !onContact()) return;
    if (permitted && !link.isConnected) document.body.append(link);
    if (!permitted) link.remove();
  }
  link.addEventListener("click", async event => {
    event.preventDefault();
    if (await allowed() && onContact()) location.assign(link.href);
    else link.remove();
  });
  function routeChanged() {
    const contact = onContact();
    if (contact === previous) return;
    previous = contact;
    void sync();
  }
  for (const event of ["focus","pageshow","storage"]) window.addEventListener(event, () => void sync());
  window.addEventListener("popstate", routeChanged);
  window.navigation?.addEventListener("currententrychange", routeChanged);
  setInterval(routeChanged, 750);
  setInterval(() => { if (onContact() && !document.hidden) void sync(); }, 15000);
  routeChanged();
})();
