// staff-admin (A7a) in the fake stack: the function's own handler, run as it is
// (services/staff-admin/handler.ts; Node strips its types), in front of a fake of what it calls: its
// RPCs, written from supabase/migrations/20261217090000_staff_admin.sql and
// 20261229110000_staff_accounts.sql (with the Staff page's two reads from there), and the Auth admin
// endpoints. So the Users page is tested against the function's real order of checks and its real
// answers. The RPCs here are not the database: SQL tests 0038 and 0043 check the database itself.
import { randomUUID } from "node:crypto";
import { authAdmin } from "../../../../services/staff-admin/auth-admin.ts";
import { mayAccess } from "./role-matrix.mjs";
import { handle } from "../../../../services/staff-admin/handler.ts";

export const SERVICE_KEY = "fixture-service-role";
const ADMIN_ORIGIN = "http://localhost:3100";

export function staffAdminFake({ state, staffRole, canExecute, matrix }) {
  const raise = (status, code, message) => ({
    status,
    body: { code, message, details: null, hint: null },
  });
  const profileOf = (id) => state.accounts.get(id)?.profile ?? null;
  const audit = (claims, action, target, after) =>
    state.audit.push({
      actor_id: claims.sub,
      action: `staff_admin.${action}`,
      entity_id: target,
      after,
    });

  function revokeSessions(userId) {
    let count = 0;
    for (const [id, session] of state.sessions) {
      if (session.userId !== userId) continue;
      state.sessions.delete(id);
      for (const [token, sessionId] of state.refresh)
        if (sessionId === id) state.refresh.delete(token);
      count += 1;
    }
    return count;
  }

  /** app_auth.require_superadmin(): null when it passes, else the refusal. */
  function gate(claims) {
    if (!claims) return raise(401, "PGRST301", "JWT expired");
    if (claims.aal !== "aal2")
      return raise(403, "42501", "not allowed: two-step sign-in (aal2) is required");
    if (staffRole(claims) !== "superadmin")
      return raise(
        403,
        "42501",
        "not allowed: only an owner (superadmin) can manage staff accounts",
      );
    return null;
  }

  const rpcs = {
    staff_admin_caller: (claims) => ({ status: 200, body: claims.sub }),
    staff_admin_invite: (claims, b) => {
      const account = state.accounts.get(b.p_user_id);
      if (!account) return raise(404, "PT404", "no such user");
      if (!account.pending)
        return raise(
          409,
          "PT409",
          "this person has already signed in: change their role on the Users page instead",
        );
      if (account.profile?.brand_id)
        return raise(409, "PT409", "this person is a brand user, not staff");
      account.profile = {
        brand_id: null,
        brand_role: null,
        platform_role: b.p_role,
        active: true,
        display_name: b.p_display_name ?? account.profile?.display_name ?? null,
      };
      audit(claims, "invite", account.id, { role: b.p_role, active: true });
      return { status: 200, body: { user_id: account.id, role: b.p_role, active: true } };
    },
    staff_admin_change_role: (claims, b) => {
      const id = b.p_user_id;
      const profile = profileOf(id);
      if (!profile?.platform_role) return raise(404, "PT404", "no such staff member");
      const role = profile.platform_role;
      const otherOwner = [...state.accounts.values()].some(
        (a) => a.id !== id && a.profile?.platform_role === "superadmin" && a.profile.active,
      );
      if (role === "superadmin" && profile.active && b.p_role !== "superadmin" && !otherOwner)
        return raise(
          409,
          "PT409",
          "this is the last active owner (superadmin): make someone else an owner first",
        );
      if (id === claims.sub) return raise(409, "PT409", "you can't do this to your own account");
      if (role === b.p_role) return raise(409, "PT409", "this person already has this role");
      profile.platform_role = b.p_role;
      audit(claims, "change_role", id, { role: b.p_role });
      return {
        status: 200,
        body: { user_id: id, role: b.p_role, previous_role: role, active: profile.active },
      };
    },
    staff_admin_apply: (claims, b) => {
      const id = b.p_user_id;
      const profile = profileOf(id);
      if (!profile || profile.brand_id) return raise(404, "PT404", "no such staff member");
      const owners = [...state.accounts.values()].filter(
        (a) => a.profile?.platform_role === "superadmin" && a.profile.active,
      );
      if (b.p_action === "switch_off" && owners.length === 1 && owners[0].id === id)
        return raise(
          409,
          "PT409",
          "this is the last active owner (superadmin): switch someone else on as owner first",
        );
      if (id === claims.sub) return raise(409, "PT409", "you can't do this to your own account");
      const role = profile.platform_role;
      let result;
      if (b.p_action === "resend") {
        const account = state.accounts.get(id);
        if (!account.pending)
          return raise(409, "PT409", "this person has already accepted the invite and signed in");
        audit(claims, "resend", id, { role });
        return { status: 200, body: { user_id: id, action: "resend", email: account.email } };
      }
      if (b.p_action === "switch_off") {
        profile.active = false;
        result = { role, active: false, sessions_revoked: revokeSessions(id) };
      } else if (b.p_action === "switch_on") {
        profile.active = true;
        result = { role, active: true };
      } else if (b.p_action === "reset_totp") result = { role };
      else result = { sessions_revoked: revokeSessions(id) };
      audit(claims, b.p_action, id, result);
      return { status: 200, body: { ...result, user_id: id, action: b.p_action } };
    },
  };

  // The Staff page's reads. state.staffReads: "ok"; "missing": the migration isn't applied (then
  // change_role isn't there either); "down".
  const HOUR = 3_600_000;
  const reads = {
    admin_staff_accounts: {
      allowed: (role) => mayAccess(matrix, role, "staff", "r"),
      rows: () =>
        [...state.accounts.values()]
          .filter((a) => a.profile?.platform_role)
          .map((a, i) => ({
            user_id: a.id,
            email: a.email,
            last_active_at: a.pending ? null : new Date(Date.now() - i * 5 * HOUR).toISOString(),
            invite_status: a.pending ? "pending" : "accepted",
          })),
    },
    admin_role_matrix: {
      allowed: (role) => role !== null,
      rows: () =>
        matrix.roles.flatMap((role) =>
          matrix.areas.map((area) => ({
            role,
            role_label: matrix.labels[role],
            role_description: "",
            area,
            area_label: matrix.areaLabels[area],
            access: matrix.access[role][area],
          })),
        ),
    },
  };

  /** One of the two reads, or null for any other function. */
  function read(name, claims) {
    if (!Object.hasOwn(reads, name)) return null;
    if (state.staffReads === "missing") return raise(404, "PGRST202", "no such function");
    if (state.staffReads === "down") return raise(500, "XX000", "down");
    if (!claims || !canExecute(claims, `public.${name}`) || !reads[name].allowed(staffRole(claims)))
      return raise(403, "42501", "not allowed");
    return { status: 200, body: reads[name].rows() };
  }

  /** A staff_admin_* RPC through PostgREST, or null for any other function. */
  function rpc(name, claims, b) {
    const run = rpcs[name];
    if (!run) return null;
    if (name === "staff_admin_change_role" && state.staffReads === "missing")
      return raise(404, "PGRST202", "no such function");
    if (claims && !canExecute(claims, `public.${name}`))
      return raise(403, "42501", `permission denied for function ${name}`);
    return gate(claims) ?? run(claims, b);
  }

  /** Auth's admin endpoints, for the service role only; null for any other path. */
  function auth(method, pathname, apikey, b) {
    const factors = /^\/auth\/v1\/admin\/users\/([^/]+)\/factors(?:\/([^/]+))?$/.exec(pathname);
    if (pathname !== "/auth/v1/invite" && !factors) return null;
    if (apikey !== SERVICE_KEY)
      return { status: 403, body: { error_code: "not_admin", msg: "User not allowed" } };
    if (factors) {
      const [, userId, factorId] = factors;
      if (method === "DELETE") {
        state.factors.delete(factorId);
        return { status: 200, body: { id: factorId } };
      }
      const own = [...state.factors.values()].filter((f) => f.userId === userId);
      return {
        status: 200,
        body: own.map((f) => ({ id: f.id, factor_type: "totp", status: f.status })),
      };
    }
    let account = state.byEmail.get(b.email);
    if (account && !account.pending)
      return { status: 422, body: { error_code: "email_exists", msg: "already registered" } };
    if (!account) {
      account = {
        id: randomUUID(),
        email: b.email,
        password: null,
        totp: null,
        profile: null,
        pending: true,
        created_at: new Date().toISOString(),
      };
      state.accounts.set(account.id, account);
      state.byEmail.set(account.email, account);
    }
    state.mailbox.push({ email: account.email, type: "invite", link: "" });
    return { status: 200, body: { id: account.id, email: account.email } };
  }

  /**
   * The function's endpoint, by state.staffAdmin: "ok"; "missing" (not deployed: the platform's own
   * 404); "unconfigured" (index.ts without its settings); "lost" (the work is done and the
   * connection drops before the answer); "odd" (a 200 that isn't the function's).
   */
  async function serve(request) {
    if (state.staffAdmin === "missing")
      return Response.json(
        { code: "NOT_FOUND", message: "Requested function was not found" },
        { status: 404 },
      );
    if (state.staffAdmin === "unconfigured")
      return Response.json({ error: "Not configured." }, { status: 503 });
    if (state.staffAdmin === "odd") return Response.json({ ok: true });
    const response = await handle(request, {
      supabaseUrl: state.url,
      anonKey: "sb_publishable_fixture",
      allowedOrigins: [ADMIN_ORIGIN],
      inviteRedirect: `${ADMIN_ORIGIN}/set-password`,
      fetch,
      authAdmin: () => authAdmin({ supabaseUrl: state.url, serviceKey: SERVICE_KEY, fetch }),
      log: (level, event, fields) => state.functionLog.push({ level, event, ...fields }),
    });
    return state.staffAdmin === "lost" && request.method === "POST" ? null : response;
  }

  return { rpc, read, auth, serve };
}
