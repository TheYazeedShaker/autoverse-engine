import { count, dayWords, daysBetween, featureWords } from "../../lib/commercial/words";
import { contractCopy } from "./contract-copy";
import { STATUS } from "./copy";

// What a change does to a client that uses N-Gen now, in words: the database's own answer to "what would this do?",
// before and after. Pure.

export interface Use {
  status: string | null;
  managed: boolean | null;
  trial_ended: boolean;
  tokens: {
    monthly?: number | null | undefined;
    allowance?: number | null | undefined;
    term?: boolean | undefined;
    period_from?: string | null | undefined;
    period_to?: string | null | undefined;
    packs?: number | null | undefined;
    total?: number | null | undefined;
  };
  bills: boolean;
  next_invoice_on: string | null;
  configurators_pause_on: string | null;
}
export interface Effect {
  /** null: the client notices nothing. */
  confirm: string | null;
  features: { key: string; before?: unknown; after?: unknown }[];
  before: Use;
  after: Use;
}
export interface EffectLine {
  what: string;
  before: string;
  after: string;
}
export type FeatureName = { key: string; label: string; kind: string };

const copy = contractCopy.effect;
const TOKENS = "studio.credits_monthly";
const over = (u: Use) =>
  !u.status || u.status === "ended" || u.status === "cancelled" || u.trial_ended;

const statusWords = (u: Use) =>
  u.trial_ended
    ? copy.trialOver
    : u.status && Object.hasOwn(STATUS, u.status)
      ? STATUS[u.status as keyof typeof STATUS].label
      : copy.noContract;

function tokensGiven(u: Use): string {
  if (over(u)) return copy.none;
  if (u.managed === false) return copy.noPlan;
  const t = u.tokens;
  if (t.term) return copy.forContract(count(t.allowance ?? 0));
  const n = count(t.monthly ?? 0);
  if (u.status === "trial") return copy.forTrial(n);
  const year = t.period_from && t.period_to && daysBetween(t.period_from, t.period_to) > 40;
  return year ? copy.aYear(n) : copy.aMonth(n);
}
const period = ({ tokens: t }: Use) =>
  !t.period_from
    ? copy.none
    : t.period_to
      ? copy.between(dayWords(t.period_from), dayWords(t.period_to))
      : copy.since(dayWords(t.period_from));

export function effectWords(
  { confirm, features, before, after }: Effect,
  names: readonly FeatureName[],
): { lines: EffectLine[]; notes: string[] } {
  if (confirm === null) return { lines: [], notes: [copy.nothing] };
  const lines: EffectLine[] = [];
  const line = (what: string, say: (u: Use) => string) => {
    const [was, now] = [say(before), say(after)];
    if (was !== now) lines.push({ what, before: was, after: now });
  };
  line(copy.contract, statusWords);
  line(copy.tokens, tokensGiven);
  line(copy.left, (u) => count(u.tokens.total ?? 0));
  if (!over(after)) line(copy.period, period);
  // A contract that starts or ends changes every feature at once: said in one sentence below.
  if (!over(before) && !over(after) && before.managed !== false)
    for (const f of features) {
      if (f.key === TOKENS) continue;
      const name = names.find((n) => n.key === f.key);
      const say = (v: unknown) => featureWords(name?.kind, v ?? null);
      lines.push({ what: name?.label ?? f.key, before: say(f.before), after: say(f.after) });
    }
  line(copy.invoice, (u) => (u.next_invoice_on ? dayWords(u.next_invoice_on) : copy.none));
  line(copy.pause, (u) =>
    u.configurators_pause_on ? copy.offOn(dayWords(u.configurators_pause_on)) : copy.stayOn,
  );

  const notes: string[] = [];
  if (over(after) && !over(before)) notes.push(copy.closes);
  if (!over(after) && (over(before) || before.managed === false)) notes.push(copy.opens);
  if (after.status === "paused" && before.status !== "paused") notes.push(copy.paused);
  if (after.bills && !before.bills) notes.push(copy.billingStarts);
  if (after.configurators_pause_on && over(after))
    notes.push(copy.stillPauses(dayWords(after.configurators_pause_on)));
  notes.push(copy.soon);
  return { lines, notes };
}
