import { Icon } from "@autoverse/ui";
import { Check, TriangleAlert } from "lucide-react";
import { healthOf } from "../../../app/catalogue/groups";
import { namesFrom, wrongNow } from "../../../app/system/model";
import type { StaffMember } from "../../../lib/auth/decide";
import type { StaffArea } from "../../../lib/auth/roles";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { askCatalogue, askProblems } from "../../../lib/overview/asks";
import { v2Copy } from "../../../lib/overview/copy-v2";
import { STAFF_ROUTES } from "../../../lib/routes";
import Link from "../../link";
import { placesOf } from "./parts";

const copy = v2Copy.status;
const SHOWN = 3;
const CARD = "admin-card border-admin-line text-dense rounded-lg border px-4 py-3";

/** The first line of the page: everything works, or what doesn't, as the System page says it. */
export async function Status({
  staff,
  open,
}: {
  staff: StaffMember;
  open: ReadonlySet<StaffArea>;
}) {
  const [{ failing, open: problems }, catalogue, { map, scope }, linked] = await Promise.all([
    askProblems(),
    open.has("catalogue") ? askCatalogue(staff) : null,
    placesOf(staff),
    isFlagEnabled(FLAGS.adminSystem, ADMIN_DISTINCT_ID),
  ]);
  const now = new Date();
  if (!failing || failing === "missing" || problems === null)
    return (
      <p role="status" className={`${CARD} text-admin-error font-semibold`}>
        {copy.failed}
      </p>
    );
  const here = (r: { brand_id: string | null; model_id: string | null }) =>
    r.brand_id === null ||
    r.model_id === null ||
    scope.has(r.brand_id, r.model_id) ||
    scope.shared(r.brand_id, r.model_id);
  const wrong = wrongNow(
    failing.filter(here),
    problems === "missing" ? [] : problems.filter(here),
    namesFrom(map),
    now,
  );
  const health =
    catalogue?.kind === "ok" ? healthOf(catalogue.data.cars.flatMap((c) => c.sides)) : null;
  const facts = [
    health && copy.configurators(health.working, health.working + health.failing),
    health && health.unchecked > 0 && copy.unchecked(health.unchecked),
    v2Copy.asOf(
      now.toLocaleTimeString("en-GB", {
        timeZone: "Africa/Cairo",
        hour: "2-digit",
        minute: "2-digit",
      }),
    ),
  ].filter(Boolean);
  const bad = wrong.length > 0;
  const content = (
    <>
      <span
        className={`me-auto flex items-center gap-2 text-base font-semibold ${bad ? "text-admin-error" : ""}`}
      >
        <Icon
          icon={bad ? TriangleAlert : Check}
          size="md"
          className={bad ? "" : "text-admin-success"}
        />
        {bad ? copy.wrong(wrong.length) : copy.fine}
      </span>
      {facts.map((f) => (
        <span key={String(f)} className="text-admin-ink-muted">
          {f}
        </span>
      ))}
      {bad ? (
        <span className="flex w-full flex-col gap-1">
          {wrong.slice(0, SHOWN).map((w) => (
            <span key={w.key}>
              <b className="font-semibold">{w.label}</b>{" "}
              <span className="text-admin-ink-muted">{w.note}</span>
            </span>
          ))}
          {wrong.length > SHOWN ? (
            <span className="text-admin-ink-muted">{copy.more(wrong.length - SHOWN)}</span>
          ) : null}
        </span>
      ) : null}
    </>
  );
  const line = `${CARD} flex min-h-14 flex-wrap items-center gap-x-6 gap-y-1`;
  return (
    <section aria-label={copy.label}>
      {linked ? (
        <Link
          href={STAFF_ROUTES.system.path}
          prefetch={false}
          className={`${line} hover:bg-admin-well focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2`}
        >
          {content}
        </Link>
      ) : (
        <div className={line}>{content}</div>
      )}
    </section>
  );
}
