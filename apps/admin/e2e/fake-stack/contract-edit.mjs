// A client's contract, charges, exceptions and top-ups changed in the fake stack: a fake of the functions of
// 20261231390000_contracts_edit.sql, on top of client-edit.mjs's fixtures until the next reset, reached through
// admin-mutate's own handler. This is not the database: SQL test 0079 checks that. The film (charge 3) and the older
// top-up are on an invoice.
import { createHash } from "node:crypto";
import { cairoToday, contract, contractRow, day, hides } from "./clients.mjs";
import { adminPlans, PLAN_FEATURES, planGives } from "./plans.mjs";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const md5 = (x) => createHash("md5").update(JSON.stringify(x)).digest("hex");
const TOKENS = "studio.credits_monthly";
const INVOICED = { charge: 3, topup: 2 };
const offset = (date) =>
  date === null || date === undefined
    ? null
    : Math.round(
        (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${cairoToday()}T00:00:00Z`)) / 864e5,
      );
const REFUSED = {
  first: () =>
    raise(
      409,
      "PT409",
      "somebody else changed this client's contract, charges, exceptions or top-ups first: look again",
    ),
  other: () =>
    raise(
      409,
      "PT409",
      "what this does to the client isn't what you said yes to: look at it again",
    ),
  owner: () => raise(403, "42501", "not allowed: only the owner sets an amount"),
};

export function contractEditFake({ state, raw, access, owner, canExecute }) {
  const stateOf = (o) => md5([o.status, o.live, o.items, o.overrides, o.packs, o.corrects]);
  const running = (o) => ["active", "past_due"].includes(o.live?.status);
  const taken = (o, id) =>
    Object.entries(o.corrects ?? {})
      .filter(([, wrong]) => wrong === id)
      .reduce((sum, [n]) => sum + o.packs[n - 1][0], 0);
  const leftOf = (o, id) => (o.corrects?.[id] ? 0 : o.packs[id - 1][0] + taken(o, id));

  function use(o) {
    const c = o.live;
    const over = !c || (c.status === "trial" && c.trialEnds !== null && c.trialEnds < 0);
    const features = over
      ? Object.fromEntries(PLAN_FEATURES.map((f) => [f.key, f.kind === "flag" ? false : 0]))
      : planGives(c.plan_id);
    if (c?.status === "trial" && !over) features[TOKENS] = 1000;
    if (!over)
      for (const [key, value, , until] of o.overrides ?? [])
        if (until === null || until >= 0) features[key] = value;
    const monthly = features[TOKENS] ?? 0;
    const packs = running(o)
      ? (o.packs ?? []).reduce(
          (sum, p, i) => sum + (p[3] >= 0 ? Math.max(0, leftOf(o, i + 1)) : 0),
          0,
        )
      : 0;
    const bills = running(o) && (c.price ?? 1) > 0;
    return {
      features,
      status: c?.status ?? (o.past?.length ? "ended" : null),
      managed: c || o.past?.length ? true : false,
      trial_ended: Boolean(c) && over,
      tokens: {
        monthly,
        used: o.credits.used,
        packs,
        total: Math.max(0, monthly - o.credits.used) + packs,
        period_from: over ? null : day(Math.max(c.starts, -20)),
        period_to:
          over || (c.status === "trial" && c.trialEnds === null)
            ? null
            : day(c.status === "trial" ? c.trialEnds : c.billing_cycle === "yearly" ? 344 : 10),
      },
      bills,
      next_invoice_on: bills ? day(11) : null,
      configurators_pause_on:
        (c ?? o.past?.[0])?.auto_pause_on_end && (c ?? o.past[0]).ends !== null
          ? day((c ?? o.past[0]).ends + 1)
          : null,
    };
  }

  /** What a change does: on a copy for a preview; the same on the client itself once it is said yes to. */
  function change(o, a, act, answer = {}) {
    if (a.p_expected_state !== stateOf(o)) return REFUSED.first();
    const copy = structuredClone(o);
    const [was, before] = [stateOf(o), use(o)];
    const refused = act(copy);
    if (refused) return refused;
    const after = use(copy);
    const features = [...new Set([...Object.keys(before.features), ...Object.keys(after.features)])]
      .filter((k) => before.features[k] !== after.features[k])
      .map((key) => ({
        key,
        before: before.features[key] ?? null,
        after: after.features[key] ?? null,
      }));
    const known = (u) => ({
      ...u,
      features: 0,
      tokens: { ...u.tokens, used: 0, total: 0, packs: after.tokens.packs - before.tokens.packs },
    });
    const same = JSON.stringify(known(before)) === JSON.stringify(known(after));
    const effect = {
      confirm:
        same && features.length === 0 && before.tokens.packs === after.tokens.packs
          ? null
          : md5([features, known(before), known(after)]),
      features,
      before: { ...before, features: undefined },
      after: { ...after, features: undefined },
    };
    const changed = stateOf(copy) !== was;
    const said = (saved) => ({
      status: 200,
      body: { ...answer, saved, changed, state: stateOf(saved ? copy : o), effect },
    });
    if (a.p_preview || !changed) return said(false);
    if (a.p_confirmed !== effect.confirm) return REFUSED.other();
    copy.credits = { ...copy.credits, packs: after.tokens.packs, monthly: after.tokens.monthly };
    copy.credits.monthly_left = Math.max(0, after.tokens.monthly - copy.credits.used);
    if (!copy.live) Object.assign(copy.credits, { period_from: null, period_to: null });
    Object.assign(o, copy);
    if (!copy.live) delete o.live;
    return said(true);
  }

  const DAYS = {
    starts_on: "starts",
    renews_on: "renews",
    ends_on: "ends",
    trial_ends_on: "trialEnds",
  };
  const charge = (o, id) => (o.live ? o.items?.[id - 1] : undefined);
  const NO_CHARGE = () => raise(404, "PT404", "no such charge on this contract");

  const rpcs = {
    admin_contract_to_edit: [
      null,
      (o, _a, { money, clients, prices }) => {
        const row = o.live ? contractRow(o.live, money) : null;
        const plan = planGives(o.live?.plan_id);
        const { features: _features, ...now } = use(o);
        return {
          status: 200,
          body: {
            state: stateOf(o),
            today: cairoToday(),
            client: {
              id: o.id,
              name: o.name,
              currency: o.currency ?? "USD",
              archived: o.status === "ended",
            },
            may: {
              contract: clients,
              amount: clients && money,
              exceptions: prices,
              topups: prices,
            },
            contract: row && {
              ...row,
              notes_withheld: !money && Boolean(hides(o.live.notes)),
            },
            use: now,
            charges: (o.items ?? []).flatMap((item, i) =>
              item && o.live
                ? [
                    {
                      id: i + 1,
                      kind: item[0],
                      ref: item[1],
                      label: item[2],
                      quantity: item[3],
                      unit_price: money ? item[4] : null,
                      priced: item[4] !== null,
                      recurring: item[5],
                      starts_on: day(item[6]),
                      ends_on: day(item[7]),
                      invoiced: i + 1 === INVOICED.charge,
                    },
                  ]
                : [],
            ),
            exceptions: (o.overrides ?? []).map(([key, value, reason, until]) => ({
              key,
              value,
              reason: !money && hides(reason) ? null : reason,
              expires_on: day(until),
              ended: until !== null && until < 0,
            })),
            topups: prices
              ? (o.packs ?? []).map((p, i) => ({
                  id: i + 1,
                  tokens: p[0],
                  left: leftOf(o, i + 1),
                  price: p[1],
                  currency: "USD",
                  bought_on: day(p[2]),
                  expires_on: day(p[3]),
                  note: p[4],
                  corrects: o.corrects?.[i + 1] ?? null,
                  invoiced: i + 1 === INVOICED.topup,
                }))
              : null,
            topups_open: running(o),
            plans: adminPlans(money ? "superadmin" : "sales").plans.map((p) => ({
              ...p,
              features: undefined,
            })),
            features: PLAN_FEATURES.map((f) => ({ ...f, plan_value: plan[f.key] ?? null })),
            defaults: {
              trial_days_default: 14,
              trial_tokens: 1000,
              topup_validity_months: 6,
              ...(prices
                ? {
                    topup_packs: [
                      { tokens: 10_000, price: 300 },
                      { tokens: 50_000, price: 1350 },
                    ],
                  }
                : {}),
            },
          },
        };
      },
    ],
    admin_save_contract: [
      "clients",
      (o, a, { own }) => {
        const f = a.p_fields;
        if ("price" in f && !own) return REFUSED.owner();
        return change(o, a, (c) => {
          if (!c.live) {
            c.live = contract(90, f.plan_id, f.status, {
              currency: c.currency ?? "USD",
              starts: 0,
            });
            delete c.live.monthly_value;
          }
          if (c.live.status === "trial" && f.ends_on && (f.status ?? "trial") === "trial")
            return raise(400, "22023", "a trial has its own last day, not a contract's");
          for (const [key, value] of Object.entries(f))
            c.live[DAYS[key] ?? key] = DAYS[key] ? offset(value) : value;
          c.live.plan_name = c.live.plan_id[0].toUpperCase() + c.live.plan_id.slice(1);
          c.live.monthly_value ??= 0;
        });
      },
    ],
    admin_end_contract: [
      "clients",
      (o, a) => {
        if (!o.live) return raise(409, "PT409", "this client has no contract to end");
        if (!a.p_preview && a.p_typed_name !== o.name)
          return raise(400, "22023", "the name you typed is not this client's name");
        return change(o, a, (c) => {
          c.past = [{ ...c.live, status: "ended" }, ...(c.past ?? [])];
          c.live = null;
        });
      },
    ],
    admin_save_charge: [
      "clients",
      (o, a, { own }) => {
        const f = a.p_fields;
        if ("unit_price" in f && !own) return REFUSED.owner();
        if (a.p_expected_state !== stateOf(o)) return REFUSED.first();
        const was = a.p_id && charge(o, a.p_id);
        if (a.p_id && !was) return NO_CHARGE();
        if (was && was[4] !== null && !own)
          return raise(409, "PT409", "this charge has an amount, so only the owner changes it");
        if (a.p_id === INVOICED.charge && Object.keys(f).some((k) => k !== "ends_on"))
          return raise(409, "PT409", "this charge is on an invoice: only its last day can change");
        const now = was ? [...was] : ["addon", null, null, 1, null, true, null, null];
        const at = [
          "kind",
          "ref",
          "label",
          "quantity",
          "unit_price",
          "recurring",
          "starts_on",
          "ends_on",
        ];
        for (const [key, value] of Object.entries(f))
          now[at.indexOf(key)] = key.endsWith("_on") ? offset(value) : value;
        o.items ??= [];
        const id = a.p_id ?? o.items.push(now);
        o.items[id - 1] = now;
        return { status: 200, body: { id, changed: true, state: stateOf(o) } };
      },
    ],
    admin_remove_charge: [
      "clients",
      (o, a, { own }) => {
        if (a.p_expected_state !== stateOf(o)) return REFUSED.first();
        const was = charge(o, a.p_id);
        if (!was) return NO_CHARGE();
        if (was[4] !== null && !own)
          return raise(409, "PT409", "this charge has an amount, so only the owner removes it");
        if (a.p_id === INVOICED.charge)
          return raise(409, "PT409", "this charge is on an invoice, so it can't be removed");
        o.items[a.p_id - 1] = null;
        return { status: 200, body: { id: a.p_id, removed: true, state: stateOf(o) } };
      },
    ],
    admin_save_exception: [
      "prices",
      (o, a) =>
        change(
          o,
          a,
          (c) => {
            const row = [a.p_key, a.p_value, a.p_reason, offset(a.p_expires_on)];
            const at = (c.overrides ??= []).findIndex(([k]) => k === a.p_key);
            if (at < 0) c.overrides.push(row);
            else c.overrides[at] = row;
          },
          { key: a.p_key },
        ),
    ],
    admin_end_exception: [
      "prices",
      (o, a) =>
        change(
          o,
          a,
          (c) => {
            const row = c.overrides?.find(([k]) => k === a.p_key);
            if (!row) return raise(404, "PT404", "no such exception");
            row[3] = -1;
          },
          { key: a.p_key },
        ),
    ],
    admin_add_topup: [
      "prices",
      (o, a) =>
        change(
          o,
          a,
          (c) => {
            if (!running(c))
              return raise(
                409,
                "PT409",
                "a top-up can only be added while the contract is running or late paying",
              );
            (c.packs ??= []).push([
              a.p_tokens,
              a.p_price,
              offset(a.p_bought_on) ?? 0,
              offset(a.p_expires_on) ?? 180,
              a.p_note,
            ]);
          },
          { expires_on: a.p_expires_on },
        ),
    ],
    admin_correct_topup: [
      "prices",
      (o, a) =>
        change(o, a, (c) => {
          const was = c.packs?.[a.p_id - 1];
          if (!was) return raise(404, "PT404", "no such top-up of this client");
          const left = leftOf(c, a.p_id);
          if (a.p_tokens > left)
            return raise(
              409,
              "PT409",
              `only ${left} tokens of it are left: what the client has used can't be taken back`,
            );
          const id = c.packs.push([
            -a.p_tokens,
            -a.p_price,
            0,
            was[3],
            `Corrects top-up ${a.p_id}: ${a.p_reason}`,
          ]);
          c.corrects = { ...c.corrects, [id]: a.p_id };
        }),
    ],
  };

  return {
    handles: (name) => Object.hasOwn(rpcs, name),
    /** Somebody else's change to this client's contract, behind the page's back. */
    touch(id) {
      const o = raw(id);
      o.live.renews = (o.live.renews ?? 0) + 1;
    },
    rpc(name, claims, args) {
      if (state.clients === "missing" || state.contractEdit === "missing")
        return raise(404, "PGRST202", "no such function");
      const [area, run] = rpcs[name];
      const who = {
        clients: access(claims, "clients", "w"),
        prices: access(claims, "prices", "w"),
        money: access(claims, "finance", "r"),
        own: owner(claims),
      };
      if (!canExecute(claims, `public.${name}`) || !(area ? who[area] : who.clients || who.prices))
        return raise(403, "42501", "not allowed");
      if (state.contractEdit === "down") return raise(500, "XX000", "down");
      const o = raw(args.p_org_id);
      if (!o) return raise(404, "PT404", "no such client");
      if (area && o.status === "ended")
        return raise(409, "PT409", "this client is archived: bring it back first");
      return run(o, args, who);
    },
  };
}
