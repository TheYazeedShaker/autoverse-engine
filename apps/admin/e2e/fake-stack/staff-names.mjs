// A staff member's own name (A7b): the read and the two writes of supabase/migrations/20261231410000_staff_names.sql,
// on the fixture accounts, with its refusals in its own words. The writes are reached through admin-mutate's own
// handler. This is not the database: SQL test 0081 checks that.
const RPCS = ["admin_own_profile", "admin_set_own_name", "admin_set_staff_name"];
const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const CHANGED = "somebody else changed this first: look at it again";
/** When every fixture person last signed in. */
const SIGNED_IN = "2026-12-30T06:15:00.000000+00:00";

export function staffNamesFake({ state, access, canExecute }) {
  function rpc(name, claims, a) {
    if (state.staffNames === "missing")
      return raise(404, "PGRST202", `Could not find the function public.${name}`);
    if (state.staffNames === "down") return raise(500, "XX000", "internal error");
    const others = name === "admin_set_staff_name";
    if (
      !canExecute(claims, `public.${name}`) ||
      !access(claims, others ? "staff" : "overview", others ? "w" : "r")
    )
      return raise(403, "42501", "not allowed");
    const me = state.accounts.get(claims.sub);
    if (name === "admin_own_profile")
      return {
        status: 200,
        body: {
          name: me.profile.display_name,
          suggested_name: me.profile.display_name === null ? state.suggestedName : null,
          email: me.email,
          last_sign_in_at: SIGNED_IN,
        },
      };
    const who = others ? state.accounts.get(a.p_user_id) : me;
    if (!who?.profile?.platform_role) return raise(404, "PT404", "no such staff member");
    if (who.profile.platform_role === "superadmin" && me.profile.platform_role !== "superadmin")
      return raise(409, "PT409", "only an owner can change an owner's name");
    if (who.profile.display_name !== a.p_expected_name) return raise(409, "PT409", CHANGED);
    who.profile.display_name = a.p_name.trim();
    return { status: 200, body: { user_id: who.id, name: who.profile.display_name } };
  }
  return { rpc, handles: (name) => RPCS.includes(name) };
}
