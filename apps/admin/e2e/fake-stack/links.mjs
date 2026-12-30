// The fake's links (public.staff_links): made-up ones, and the four functions as
// supabase/migrations/20261231290000_staff_links.sql writes them. The three that change something are reached
// through admin-mutate's own handler (new-leads.mjs, serve). This is not the database: SQL test 0069 checks that.
const uuid = (n) => `11a00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const linkId = uuid;
const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const CHANGED = "somebody else changed this first: look at it again";
const AT = "2026-12-28T12:05:00.123456+00:00";

const FIRST = [
  [
    "send",
    "Website",
    "Who we are, our work and how to reach us.",
    "Anyone",
    "https://www.studio.example/",
    { languages: ["en", "zh", "de"], counted_as: "website", ok: true },
  ],
  [
    "send",
    "Company profile",
    "The company in ten minutes.",
    "Any client",
    "https://www.studio.example/profile",
    { counted_as: "profile", ok: true },
  ],
  [
    "send",
    "Pitch, the intro",
    "The short presentation, for a first meeting.",
    "A new client",
    "https://deck.studio.example/intro",
    { counted_as: "pitch intro" },
  ],
  [
    "send",
    "Pricing",
    "What each product costs.",
    "A client who asked for prices",
    "https://prices.studio.example/",
    { counted_as: "pricing", offline: true },
  ],
  [
    "send",
    "Showroom",
    "Every car of one brand in one place.",
    "A brand",
    "https://showroom.studio.example/",
    { access: "password", ok: true },
  ],
  [
    "demos",
    "Demo dealer website",
    "A configurator inside a dealer's own site.",
    "A dealer",
    "https://dealer.studio.example/",
    { ok: false },
  ],
  [
    "products",
    "Picture studio",
    "Where clients make their own pictures.",
    "Clients with a plan",
    "https://pictures.studio.example/",
    { access: "sign_in", ok: true },
  ],
  [
    "team",
    "Showroom's admin",
    "Its prices and bookings.",
    "The team",
    "https://showroom.studio.example/admin",
    { access: "password" },
  ],
  [
    "team",
    "Money sheet",
    "For two roles only.",
    "The team",
    "https://sheet.studio.example/",
    { roles: ["finance", "sales"] },
  ],
  [
    "send",
    "Pitch, in full",
    "With the figures inside.",
    "An investor",
    "https://deck.studio.example/",
    { roles: ["superadmin"] },
  ],
  [
    "demos",
    "Old demo",
    "Kept for later.",
    "Any client",
    "https://old.studio.example/",
    { hidden: true },
  ],
];

export function linksFake({ state, access, canExecute, roleOf }) {
  let links, stamp;
  /** When each link was last checked: a little while ago, so opening the page checks nothing by itself. */
  const recently = () => new Date(Date.now() - 60 * 60 * 1000).toISOString();
  // With microseconds, as PostgREST writes a time: a page that parses it would send back another one.
  const now = () => `2026-12-30T01:02:03.${String(100001 + stamp++)}+00:00`;
  function reset() {
    stamp = 0;
    links = FIRST.map(([group, name, purpose, audience, url, more], i) => {
      const { ok, ...rest } = more;
      return {
        id: uuid(i + 1),
        group,
        name,
        purpose,
        audience,
        languages: ["en"],
        url,
        access: "open",
        offline: false,
        hidden: false,
        roles: null,
        counted_as: null,
        updated_at: now(),
        check_ok: ok ?? true,
        checked_at: recently(),
        ...rest,
      };
    });
  }
  reset();
  const changes = (claims) => access(claims, "brochures", "w");
  const seen = (claims) =>
    links.filter(
      (l) =>
        (changes(claims) || !l.hidden) &&
        (l.roles === null || ["superadmin", ...l.roles].includes(roleOf(claims))),
    );

  const rpcs = {
    admin_staff_links: [
      ["overview", "r"],
      (claims) => ({
        status: 200,
        body: {
          can_change: changes(claims),
          links: seen(claims).map((l) => ({ ...l, roles: changes(claims) ? l.roles : null })),
        },
      }),
    ],
    admin_save_staff_link: [
      ["brochures", "w"],
      (claims, a) => {
        const role = roleOf(claims);
        if (a.p_roles && role !== "superadmin" && !a.p_roles.includes(role))
          return raise(
            400,
            "22023",
            "choose your own role too, or you wouldn't see this link again",
          );
        const mine = seen(claims);
        const old = mine.find((l) => l.id === a.p_id);
        if (a.p_id && !old) return raise(404, "PT404", "no such link");
        if (old && old.updated_at !== a.p_expected_updated_at) return raise(409, "PT409", CHANGED);
        if (old?.url !== a.p_url && mine.some((l) => l.url === a.p_url))
          return raise(409, "PT409", "this address is already in the list");
        const link = {
          ...(old ?? { id: uuid(100 + links.length), hidden: false }),
          group: a.p_group,
          name: a.p_name,
          purpose: a.p_purpose,
          audience: a.p_audience,
          languages: a.p_languages,
          url: a.p_url,
          access: a.p_access,
          offline: a.p_offline,
          roles: a.p_roles,
          counted_as: a.p_counted_as,
          updated_at: now(),
          check_ok: old?.url === a.p_url ? old.check_ok : null,
          checked_at: old?.url === a.p_url ? old.checked_at : null,
        };
        const stays = old && !a.p_after && old.group === a.p_group;
        const at = links.indexOf(old);
        links = links.filter((l) => l !== old);
        const place = stays
          ? at
          : a.p_after === "first"
            ? 0
            : a.p_after
              ? links.findIndex((l) => l.id === a.p_after) + 1
              : links.length;
        links.splice(place, 0, link);
        return { status: 200, body: { id: link.id, updated_at: link.updated_at } };
      },
    ],
    admin_hide_staff_link: [
      ["brochures", "w"],
      (claims, a) => {
        const link = seen(claims).find((l) => l.id === a.p_id);
        if (!link) return raise(404, "PT404", "no such link");
        if (link.updated_at !== a.p_expected_updated_at) return raise(409, "PT409", CHANGED);
        Object.assign(link, { hidden: a.p_hidden, updated_at: now() });
        return { status: 200, body: { id: link.id, updated_at: link.updated_at } };
      },
    ],
    admin_staff_links_checked: [
      ["overview", "r"],
      (claims, a) => {
        const mine = seen(claims);
        let kept = 0;
        for (const r of a.p_results) {
          const link = mine.find((l) => l.id === r.id && l.url === r.url);
          if (!link) continue;
          Object.assign(link, { check_ok: r.ok, checked_at: new Date().toISOString() });
          kept++;
        }
        return { status: 200, body: { kept } };
      },
    ],
  };
  return {
    reset,
    list: () => links,
    /** "old": the last check was days ago. "never": there was none. */
    checked(when) {
      for (const l of links)
        Object.assign(
          l,
          when === "never" ? { check_ok: null, checked_at: null } : { checked_at: AT },
        );
    },
    /** As if a colleague had just saved it. */
    touch: (name) => void (links.find((l) => l.name === name).updated_at = now()),
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, args) {
      if (state.staffLinks === "missing") return raise(404, "PGRST202", "no such function");
      const [[area, need], run] = rpcs[name];
      if (!canExecute(claims, `public.${name}`) || !access(claims, area, need))
        return raise(403, "42501", "not allowed");
      if (state.staffLinks === "down") return raise(500, "XX000", "down");
      return run(claims, args);
    },
  };
}
