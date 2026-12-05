import { createClient } from "npm:@supabase/supabase-js@2.89.0";

const url = Deno.env.get("SUPABASE_URL");
const origins = new Map([
  ["https://ihxhdvyzyonphrrufhdw.supabase.co", "https://safwatalengaz.com"],
  ["https://ajkxaivtcwsefazfyqfm.supabase.co", "https://safwat-project02-review.safwat-alengaz.workers.dev"],
]);
const origin = origins.get(url ?? "");
const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const headers = {
  ...(origin && { "Access-Control-Allow-Origin": origin }),
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const response = (status: number, code: string) =>
  Response.json({ code }, { status, headers });

Deno.serve(async (request) => {
  if (!origin || !url || !publicKey || !serviceKey)
    return response(503, "staging_not_configured");
  if (request.headers.get("Origin") !== origin) return response(403, "origin_denied");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return response(405, "method_denied");
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return response(401, "sign_in_required");
  const caller = createClient(url, publicKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: identity, error: userError } = await caller.auth.getUser(authorization.slice(7));
  if (userError || !identity.user?.email_confirmed_at) return response(401, "sign_in_required");
  const { data: role, error: roleError } = await caller.rpc("safwat_v2_access_role");
  if (roleError || role !== "OWNER_ADMIN") return response(403, "owner_required");

  const raw = await request.text();
  if (raw.length > 8000) return response(413, "request_too_large");
  let body;
  try { body = JSON.parse(raw); } catch { return response(400, "invalid_request"); }
  if (!body || typeof body !== "object") return response(400, "invalid_request");
  if (body.action === "modify" || body.action === "reset") {
    const targetId = typeof body.id === "string" ? body.id : "";
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(targetId))
      return response(422, "invalid_fields");

    // A caller-scoped, live directory check excludes the owner and legacy-role accounts.
    const directory = await caller.rpc("safwat_staff_managed_directory");
    if (directory.error) return response(403, "assignment_denied");
    const staff = directory.data?.find((row: { id: string }) => row.id === targetId);
    if (!staff) return response(404, "staff_not_found");

    if (body.action === "reset") {
      if (!staff.confirmed || !staff.email) return response(409, "email_verification_required");
      const audit = await caller.rpc("safwat_staff_request_recovery", { target: targetId });
      if (audit.error || audit.data !== staff.email) return response(403, "assignment_denied");
      const { error } = await caller.auth.resetPasswordForEmail(staff.email, {
        redirectTo: origin + "/account/",
      });
      if (error) return response(error.status === 429 ? 429 : 503, "password_reset_unavailable");
      return response(200, "password_reset_requested");
    }

    if (typeof body.version !== "string" || !/^[1-9]\d{0,17}$/.test(body.version) ||
        typeof body.active !== "boolean")
      return response(422, "invalid_fields");
    const service = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await service.rpc("safwat_staff_commit", {
      actor: identity.user.id, target: targetId, employee_name: body.name,
      requested: body.permissions, enable_access: body.active, expected_version: body.version,
    });
    if (error) return response(error.code === "40001" ? 409 : error.code === "42501" ? 403 : 422,
      error.code === "40001" ? "staff_version_changed" : "assignment_denied");
    return response(200, "staff_updated");
  }
  if (body.action !== undefined) return response(400, "invalid_request");
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const permissions = body.permissions;
  if (!name || name.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !Array.isArray(permissions) || !permissions.length || permissions.length > 17 ||
      permissions.some((permission) => typeof permission !== "string") ||
      (password && (password.length < 12 || new TextEncoder().encode(password).length > 72)))
    return response(422, "invalid_fields");

  const backend = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const lookup = () => backend.rpc("safwat_staff_provisioning_target", {
    actor: identity.user.id, target_email: email, requested: permissions,
  });
  let { data: target, error } = await lookup();
  if (error) return response(error.code === "42501" ? 403 : 422, "assignment_denied");
  if (!target) {
    if (!password) return response(422, "password_required");
    const created = await backend.auth.admin.createUser({
      email, password, email_confirm: false,
      app_metadata: { safwat_staff_provisioning: true },
    });
    // Re-read after a duplicate or an ambiguous response. Never reset an existing credential.
    ({ data: target, error } = await lookup());
    if (error || !target) return response(created.error?.status === 429 ? 429 : 503, "identity_unavailable");
  }
  if (target.existing_profile) return response(409, "staff_already_exists");
  if (!target.confirmed && !target.managed) return response(409, "email_verification_required");

  const committed = await backend.rpc("safwat_staff_commit", {
    actor: identity.user.id, target: target.id, employee_name: name,
    requested: permissions, enable_access: true, expected_version: null,
  });
  if (committed.error) {
    return response(committed.error.code === "40001" ? 409 : 503, "assignment_not_committed");
  }
  if (!target.confirmed) {
    const verification = await caller.auth.resend({ type: "signup", email, options: { emailRedirectTo: origin + "/account/" } });
    if (verification.error) return response(202, "assigned_verification_email_pending");
  }
  return response(201, target.confirmed ? "assigned" : "assigned_pending_email_confirmation");
});
