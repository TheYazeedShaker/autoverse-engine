import { Button } from "@autoverse/ui";
import type { ReactNode } from "react";
import Link from "../../components/link";
import { ThemeToggle } from "../../components/shell/theme-toggle";
import { allows, readAccess } from "../../lib/auth/access";
import type { StaffMember } from "../../lib/auth/decide";
import { AREA_LABELS, ROLE_LABELS, STAFF_AREAS } from "../../lib/auth/roles";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { STAFF_ROUTES } from "../../lib/routes";
import { profileCopy as copy } from "./copy";
import { readOwnProfile } from "./load";
import { NameForm } from "./name-form";

// Your profile (A7b): the person's own name, to set, and what the admin knows about their account, to read. Every
// role has it. What they may open comes from the database's own table, as everywhere else.

const signedIn = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Cairo",
});

function Panel({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense flex min-w-0 flex-col gap-3 rounded-lg border px-4 py-4"
    >
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-admin-ink-muted text-xs">{label}</dt>
    <dd className="wrap-anywhere">{children}</dd>
  </div>
);

export async function Profile({ staff }: { staff: StaffMember }) {
  const [read, access] = await Promise.all([
    readOwnProfile(),
    readAccess(await serverClient(), await requestLogger()),
  ]);
  const own = read.kind === "ok" ? read.own : null;
  const named = (change: boolean) =>
    "cells" in access
      ? STAFF_AREAS.filter(
          (area) =>
            allows(access.cells, staff, area, "r") &&
            allows(access.cells, staff, area, "w") === change,
        ).map((area) => AREA_LABELS[area])
      : [];
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <Panel id="profile-name" title={copy.name.title}>
        <p className="text-admin-ink-muted">{copy.name.why}</p>
        {own ? (
          <NameForm name={own.name} suggested={own.suggested_name} />
        ) : read.kind === "missing" ? (
          <p>{copy.name.notReady}</p>
        ) : (
          <p role="alert" className="text-admin-error">
            {copy.name.failed}
          </p>
        )}
      </Panel>

      <Panel id="profile-account" title={copy.account.title}>
        <dl className="flex flex-col gap-3">
          {own?.email ? <Row label={copy.account.email}>{own.email}</Row> : null}
          <Row label={copy.account.role}>
            <span className="font-semibold">{ROLE_LABELS[staff.role]}</span>
            <span className="text-admin-ink-muted block">{copy.roles[staff.role]}</span>
          </Row>
          {own?.last_sign_in_at ? (
            <Row label={copy.account.lastSignIn}>
              {signedIn.format(new Date(own.last_sign_in_at))}
            </Row>
          ) : null}
          <Row label={copy.account.twoStep}>
            {/* Nobody gets here without it: the guard asks for it on every page. */}
            {copy.account.twoStepOn}
            <span className="text-admin-ink-muted block">{copy.account.twoStepReset}</span>
          </Row>
        </dl>
        <div className="flex items-center justify-between gap-3">
          <span>{copy.account.theme}</span>
          <ThemeToggle />
        </div>
        <div className="border-admin-line flex flex-wrap gap-2 border-t pt-3">
          <Button asChild size="sm" variant="secondary" className="min-h-11">
            <Link href={STAFF_ROUTES.setPassword.path} prefetch={false}>
              {copy.account.password}
            </Link>
          </Button>
          <form action="/sign-out" method="post">
            <Button type="submit" size="sm" variant="secondary" className="min-h-11">
              {copy.account.signOut}
            </Button>
          </form>
        </div>
      </Panel>

      <Panel id="profile-areas" title={copy.areas.title}>
        <p className="text-admin-ink-muted">{copy.areas.note}</p>
        {"cells" in access ? (
          <dl className="flex flex-col gap-3">
            {[true, false].map((change) => (
              <Row key={String(change)} label={change ? copy.areas.change : copy.areas.view}>
                {named(change).join(", ") || copy.areas.none}
              </Row>
            ))}
          </dl>
        ) : (
          <p role="alert" className="text-admin-warning">
            {copy.areas.failed}
          </p>
        )}
      </Panel>
    </div>
  );
}
