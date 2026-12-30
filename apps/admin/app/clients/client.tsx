import { RECORD } from "../../lib/shell/shapes";
import { AreaSkeleton } from "../../components/shell/area-skeleton";
import { Tabs } from "@autoverse/ui";
import Link from "../../components/link";
import { Suspense, type ReactNode } from "react";
import { NameLink } from "../../components/name-link";
import { Fact, Facts, Rows } from "../../components/record-parts";
import { Failure } from "../../components/read-failure";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { requestCars } from "../../lib/cars/car-map";
import { readPlans, type PlansDocument } from "../../lib/commercial/plans-read";
import { openAreas } from "../../lib/shell/open-areas";
import { count, dayWords, featureWords, money } from "../../lib/commercial/words";
import { NgenOnClient } from "../analytics/ngen/on-client";
import { Bar, Line, Panel } from "../analytics/parts";
import { nameOf } from "../analytics/words";
import { LineList } from "../catalogue/view-parts";
import { Badge } from "../leads/badge";
import { brandNames, brandsOf, goTo, marketsWords, type ClientBrand } from "./brands";
import { clientsCopy as copy, ITEM_KIND, RELATIONSHIP } from "./copy";
import { PlanUse, SupportAccess } from "./limits-parts";
import { AddBrand, BrandActions } from "./edit-brands";
import { Archive, EditDetails } from "./edit-client";
import { editCopy } from "./edit-copy";
import { People } from "./edit-people";
import { requestToEdit, type ClientToEdit } from "./edit-read";
import { readClient, type ClientRecord, type Contract } from "./read";
import { marketWords, seatWords, standing, tokenWords } from "./words";

// One client (A16), in the approved Brands design's frame: its header, its tabs (each at its
// own address) and its panels. Of that design, what has no data or no safe write yet stays out: the
// theme, the surfaces, the calls to action and invoices. Whoever may change clients also gets the forms (edit-*.tsx),
// behind their own switch.

export const CLIENT_TABS = ["profile", "plan", "studio"] as const;

const href = (id: string, tab: string) => `/clients?client=${id}&tab=${tab}`;

export function Client({ id, tab, staff }: { id: string; tab: string; staff: StaffMember }) {
  return (
    <Suspense
      key={`${id} ${tab}`}
      fallback={<AreaSkeleton area="clients" label={copy.loadingOne} parts={RECORD} />}
    >
      <Record id={id} tab={tab} staff={staff} />
    </Suspense>
  );
}

async function Record({ id, tab, staff }: { id: string; tab: string; staff: StaffMember }) {
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const [read, plans, { map, linked }, open, editing] = await Promise.all([
    readClient(supabase, id, log),
    // The names of what an exception is for, and the plan's list price.
    tab === "plan" ? readPlans(supabase, log) : null,
    requestCars(staff),
    openAreas(staff),
    tab === "plan" ? null : requestToEdit(staff, id),
  ]);
  if (read.kind !== "ok")
    return (
      <Failure
        kind={read.kind}
        words={{ ...copy.failures, failed: "This client couldn't be loaded." }}
        retry={href(id, tab)}
        back={{ label: "See all clients", href: "/clients" }}
      />
    );
  const r = read.data;
  const brands = brandsOf(
    r.brands.map((b) => b.brand_id),
    map,
    linked,
  );
  const now = standing(
    r.subscription ??
      r.past_subscriptions[0] ?? {
        status: null,
        renews_on: null,
        ends_on: null,
        trial_ends_on: null,
      },
    r.today,
  );
  const plan = r.subscription?.plan_name;
  const edit = editing?.kind === "ok" ? editing.data : null;
  const names = edit
    ? brandNames([...edit.brands.map((b) => b.brand_id), ...edit.free_brands], map, linked)
    : new Map<string, string>();
  const nameOfBrand = (key: string) => names.get(key) ?? nameOf(key, "brand");
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3">
        <Link
          href="/clients"
          className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 items-center rounded-sm text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {copy.back}
        </Link>
        <h2 className="min-w-0 text-lg font-semibold break-words">{r.client.name}</h2>
        <Badge tone={now.tone}>{now.label}</Badge>
        {plan ? <Badge tone="neutral">{plan}</Badge> : null}
        <p className="text-admin-ink-muted text-xs">
          {[now.note, r.client.kind === "internal" ? copy.ours : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      <Tabs
        label={copy.tabs.label}
        tabs={CLIENT_TABS.map((t) => ({ id: t, label: copy.tabs[t], href: href(id, t) }))}
        current={tab}
        link={Link}
      />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-[3]">
          {tab === "plan" ? (
            <>
              <PlanUse id={id} />
              <Billing r={r} plans={plans?.kind === "ok" ? plans.data : null} />
            </>
          ) : tab === "studio" ? (
            <>
              <SupportAccess id={id} />
              {edit ? (
                <People
                  client={edit.client}
                  archived={edit.archived}
                  allowed={edit.seats.allowed}
                  people={edit.people.map((p) => ({
                    id: p.user_id,
                    name: p.name,
                    email: p.email,
                    role: p.role,
                    invited: p.status === "invited",
                    last: p.last_sign_in_at && dayWords(p.last_sign_in_at),
                  }))}
                />
              ) : null}
              <Studio r={r} />
              <NgenOnClient staff={staff} client={id} map={map} linked={linked} />
            </>
          ) : (
            <Profile r={r} brands={brands} edit={edit} nameOfBrand={nameOfBrand} />
          )}
          {editing && editing.kind !== "ok" && editing.kind !== "missing" ? (
            <p role="status" className="text-admin-error">
              {editCopy.failed}
            </p>
          ) : null}
          {r.money_withheld && tab !== "profile" ? (
            <p className="text-admin-ink-muted text-dense">{copy.hiddenWhy}</p>
          ) : null}
        </div>
        <aside className="min-w-0 lg:flex-1">
          <LineList title={copy.go.title} empty={copy.go.nowhere} lines={goTo(brands, open)} />
        </aside>
      </div>
      <p className="text-admin-ink-muted text-dense">{edit ? editCopy.elsewhere : copy.viewOnly}</p>
    </>
  );
}

// ---- the shared pieces

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-admin-ink-muted">{children}</span>
);
const amountOf = (
  hidden: boolean,
  amount: number | null,
  currency: string | null,
  none: string = copy.none,
) =>
  hidden ? (
    <Muted>{copy.hidden}</Muted>
  ) : amount === null || !currency ? (
    none
  ) : (
    money(amount, currency)
  );
const dayOr = (day: string | null, none: string = "Not set") =>
  day ? dayWords(day) : <Muted>{none}</Muted>;
/** A free text. One that is missing may have been withheld: the database doesn't say which. */
const textOr = (text: string | null, hidden: boolean) =>
  text ?? <Muted>{hidden ? copy.noneOrHidden : "None"}</Muted>;

// ---- Profile & Markets

function Profile({
  r,
  brands,
  edit,
  nameOfBrand,
}: {
  r: ClientRecord;
  brands: ClientBrand[];
  /** null: this person changes nothing here. */
  edit: ClientToEdit | null;
  nameOfBrand: (key: string) => string;
}) {
  const c = r.client;
  return (
    <>
      <Panel id="client-details" title="Details">
        <Facts>
          <Fact label="Name">{c.name}</Fact>
          <Fact label="Name in Arabic">
            {c.name_ar ? (
              <span lang="ar" dir="rtl">
                {c.name_ar}
              </span>
            ) : (
              <Muted>Not set</Muted>
            )}
          </Fact>
          <Fact label="Country">{c.country ?? <Muted>Not set</Muted>}</Fact>
          <Fact label="How we stand">{RELATIONSHIP[c.status]}</Fact>
          <Fact label="Billing email">{c.billing_email ?? <Muted>Not set</Muted>}</Fact>
          <Fact label="Billed in">{c.currency}</Fact>
          <Fact label="Added">{dayWords(c.created_at)}</Fact>
          <Fact label="Notes" wide>
            {textOr(c.notes, r.money_withheld)}
          </Fact>
        </Facts>
        {edit && !edit.archived ? (
          <EditDetails client={edit.client} currency_fixed={edit.currency_fixed} />
        ) : null}
      </Panel>
      <Panel id="client-brands" title="Brands and markets">
        {r.brands.length === 0 ? (
          <Line>This client has no brands yet.</Line>
        ) : edit ? null : (
          <Rows
            caption="Brands and markets"
            columns={[
              { header: "Brand" },
              { header: "Sold in" },
              { header: "Opens under, in the AI Studio" },
            ]}
            rows={brands.map((b) => ({
              key: b.keys.join(),
              cells: [
                <NameLink key="name" name={b.name} href={b.href} />,
                b.markets.length > 0 ? (
                  marketsWords(b.markets)
                ) : (
                  <Muted>{copy.unknownMarket}</Muted>
                ),
                r.brands
                  .filter((own) => b.keys.includes(own.brand_id))
                  .map((own) => marketWords(own.market))
                  .join(" · "),
              ],
            }))}
          />
        )}
        {edit ? (
          <BrandActions
            client={edit.client}
            archived={edit.archived}
            brands={edit.brands
              .map((b) => {
                const known = brands.find((k) => k.keys.includes(b.brand_id));
                return {
                  ...b,
                  name: nameOfBrand(b.brand_id),
                  href: known?.href ?? null,
                  where: editCopy.brand.where(
                    known && known.markets.length > 0 ? marketsWords(known.markets) : null,
                    marketWords(b.market),
                  ),
                };
              })
              .sort((x, y) => x.name.localeCompare(y.name, "en"))}
          />
        ) : null}
        {edit && !edit.archived ? (
          <AddBrand
            client={edit.client}
            free={edit.free_brands
              .map((key) => ({ id: key, name: nameOfBrand(key) }))
              .sort((a, b) => a.name.localeCompare(b.name, "en"))}
          />
        ) : null}
      </Panel>
      {edit && edit.client.kind === "client" ? (
        <Panel id="client-archive" title={editCopy.archive.title}>
          <Archive
            client={edit.client}
            archived={edit.archived}
            waits={edit.archive_waits_for.filter((w) => w !== "ours")}
          />
        </Panel>
      ) : null}
    </>
  );
}

// ---- Plan & Billing

const cycleWords = (c: Contract) => (c.billing_cycle === "yearly" ? "Every year" : "Every month");

/** The agreed price, or the plan's own when none was agreed. */
function Price({
  s,
  hidden,
  plans,
}: {
  s: Contract;
  hidden: boolean;
  plans: PlansDocument | null;
}) {
  if (hidden) return <Muted>{copy.hidden}</Muted>;
  const per = s.billing_cycle === "yearly" ? "a year" : "a month";
  if (s.price !== null) return `${money(s.price, s.currency)} ${per}`;
  const plan = plans?.plans.find((p) => p.id === s.plan_id);
  const list = s.billing_cycle === "yearly" ? plan?.price_yearly : plan?.price_monthly;
  return plan?.currency && typeof list === "number"
    ? `The list price, ${money(list, plan.currency)} ${per}`
    : "The list price";
}

function Billing({ r, plans }: { r: ClientRecord; plans: PlansDocument | null }) {
  const { subscription: s, money_withheld: hidden, today } = r;
  const feature = (key: string) => plans?.features.find((f) => f.key === key);
  return (
    <>
      <Panel id="client-contract" title="Contract">
        {!s ? (
          <Line>No contract is running.</Line>
        ) : (
          <Facts>
            <Fact label="Plan">{s.plan_name ?? <Muted>{copy.noPlan}</Muted>}</Fact>
            <Fact label="Billed">{cycleWords(s)}</Fact>
            <Fact label="Agreed price">
              <Price s={s} hidden={hidden} plans={plans} />
            </Fact>
            <Fact label="Worth a month">{amountOf(hidden, s.monthly_value, s.currency)}</Fact>
            <Fact label="Starts">{dayOr(s.starts_on)}</Fact>
            <Fact label="Renews">{dayOr(s.renews_on)}</Fact>
            <Fact label="Ends">{dayOr(s.ends_on, "No end date")}</Fact>
            {s.status === "trial" ? (
              <Fact label="Trial ends">{dayOr(s.trial_ends_on, "No end date")}</Fact>
            ) : null}
            <Fact label="When it ends">
              {s.auto_pause_on_end ? "Its configurators pause" : "Its configurators stay on"}
            </Fact>
            <Fact label="Notes" wide>
              {textOr(s.notes, hidden)}
            </Fact>
          </Facts>
        )}
      </Panel>
      <Panel id="client-lines" title="What else it pays for">
        {r.items.length === 0 ? (
          <Line>Nothing on top of the plan.</Line>
        ) : (
          <Rows
            caption="What else it pays for"
            columns={[
              { header: "What" },
              { header: "Kind" },
              { header: "Billed" },
              { header: "How many", number: true },
              { header: "Each", number: true },
            ]}
            rows={r.items.map((i) => ({
              key: i.id,
              cells: [
                i.label ??
                  (i.ref ? nameOf(i.ref.split("/").pop() ?? "", "model") : ITEM_KIND[i.kind]),
                ITEM_KIND[i.kind],
                <span key="when" className="flex flex-col">
                  {i.recurring ? "With the contract" : "Once"}
                  {i.starts_on && i.starts_on > today ? (
                    <Muted>From {dayWords(i.starts_on)}</Muted>
                  ) : null}
                  {i.ends_on ? (
                    <Muted>
                      {i.ends_on < today ? "Ended" : "Until"} {dayWords(i.ends_on)}
                    </Muted>
                  ) : null}
                </span>,
                count(i.quantity),
                amountOf(hidden, i.unit_price, s?.currency ?? null),
              ],
            }))}
          />
        )}
      </Panel>
      <Panel id="client-exceptions" title="Exceptions to the plan">
        {r.overrides.length === 0 ? (
          <Line>None: this client gets what its plan includes.</Line>
        ) : (
          <Rows
            caption="Exceptions to the plan"
            columns={[
              { header: "For" },
              { header: "Set to" },
              { header: "Until" },
              { header: "Why" },
            ]}
            rows={r.overrides.map((o) => ({
              key: o.feature_key,
              cells: [
                feature(o.feature_key)?.label ?? o.feature_key,
                featureWords(feature(o.feature_key)?.kind ?? "number", o.value),
                !o.expires_on
                  ? "No end date"
                  : o.expires_on < today
                    ? `Over since ${dayWords(o.expires_on)}`
                    : dayWords(o.expires_on),
                textOr(o.reason, hidden),
              ],
            }))}
          />
        )}
      </Panel>
      <Panel id="client-past" title="Past contracts">
        {r.past_subscriptions.length === 0 ? (
          <Line>None.</Line>
        ) : (
          <Rows
            caption="Past contracts"
            columns={[
              { header: "Plan" },
              { header: "How it ended" },
              { header: "From" },
              { header: "To" },
              { header: "Price", number: true },
            ]}
            rows={r.past_subscriptions.map((p) => ({
              key: p.id,
              cells: [
                p.plan_name ?? copy.noPlan,
                standing({ ...p, ends_on: null }, today).label,
                dayOr(p.starts_on),
                dayOr(p.ends_on),
                amountOf(hidden, p.price, p.currency, "List price"),
              ],
            }))}
          />
        )}
      </Panel>
    </>
  );
}

// ---- AI Studio

function Studio({ r }: { r: ClientRecord }) {
  const tokens = tokenWords(r);
  const seats = seatWords(r.seats);
  const hidden = r.money_withheld;
  return (
    <>
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <Panel id="client-tokens" title={tokens.title}>
          <div className="flex flex-col gap-2 px-4 py-4">
            {tokens.left ? (
              <>
                <p>
                  <b className="text-xl tabular-nums">{tokens.left.left}</b> of {tokens.left.of}{" "}
                  left
                </p>
                <Bar value={tokens.left.percentUsed} />
              </>
            ) : null}
            {tokens.lines.map((line) => (
              <p key={line} className="text-admin-ink-muted">
                {line}
              </p>
            ))}
          </div>
        </Panel>
        <Panel id="client-seats" title="Seats">
          <div className="flex flex-col gap-2 px-4 py-4">
            <p>
              <b className="text-xl tabular-nums">{seats.figure}</b>
            </p>
            <p className="text-admin-ink-muted">{seats.line}</p>
          </div>
        </Panel>
      </div>
      <Panel id="client-packs" title="Top-ups">
        {r.packs.length === 0 ? (
          <Line>None bought.</Line>
        ) : (
          <Rows
            caption="Top-ups"
            columns={[
              { header: "Bought" },
              { header: "Good until" },
              { header: "Note" },
              { header: "Tokens", number: true },
              { header: "Price", number: true },
            ]}
            rows={r.packs.map((p) => ({
              key: p.id,
              cells: [
                dayWords(p.bought_on),
                p.expires_on < r.today
                  ? `Expired ${dayWords(p.expires_on)}`
                  : dayWords(p.expires_on),
                textOr(p.note, hidden),
                hidden ? (
                  <Muted>{copy.hidden}</Muted>
                ) : p.credits === null ? (
                  copy.none
                ) : (
                  count(p.credits)
                ),
                amountOf(hidden, p.price, p.currency),
              ],
            }))}
          />
        )}
      </Panel>
      <Panel id="client-cars" title="Cars its Studio may use">
        {r.access.length === 0 ? (
          <Line>All of its models, and any added later.</Line>
        ) : (
          <Rows
            caption="Cars its Studio may use"
            columns={[{ header: "Model" }, { header: "Brand" }]}
            rows={r.access.map((a) => ({
              key: `${a.brand_id}/${a.model_id}`,
              cells: [nameOf(a.model_id, "model"), nameOf(a.brand_id, "brand")],
            }))}
          />
        )}
      </Panel>
    </>
  );
}
