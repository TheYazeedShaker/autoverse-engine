"use client";

import type { PlatformRole } from "@autoverse/types";
import { Button } from "@autoverse/ui";
import { useState } from "react";
import { useAction } from "../../components/use-action";
import type { ActionResult } from "../../lib/action-result";

import { linksCopy as copy, linksFailure } from "./copy";
import { LinkForm, type LinkChanges } from "./link-form";
import { LinkList } from "./link-list";
import { stateOf, type OwnLinks, type StaffLink, type Visits } from "./model";

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** The page: what doesn't work, the search, the groups, and the form for who may change the links. */
export function LinksPage({
  links,
  role,
  own,
  visits,
  check,
  changes,
}: {
  links: readonly StaffLink[];
  role: PlatformRole;
  own: Promise<OwnLinks[]>;
  visits: Promise<Visits | null>;
  check: () => Promise<ActionResult>;
  /** Given only to who may change them. */
  changes?: LinkChanges;
}) {
  const [open, setOpen] = useState<{ link: StaffLink | null; opener: HTMLElement } | null>(null);
  const checking = useAction({ onDone: () => {}, unconfirmed: linksFailure.unconfirmed });
  const failing = links.filter((l) => stateOf(l) === "failing").length;
  const checkedAt = links
    .flatMap((l) => l.check?.at ?? [])
    .sort()
    .at(-1);
  return (
    <>
      <LinkList
        links={links}
        own={own}
        visits={visits}
        onEdit={changes ? (link, opener) => setOpen({ link, opener }) : undefined}
        top={
          <>
            <div className="text-admin-ink-muted text-dense flex flex-1 flex-wrap items-center gap-x-3">
              {failing > 0 ? <b className="text-admin-warning">{copy.toCheck(failing)}</b> : null}
              <span role="status">
                {checking.busy
                  ? copy.checking
                  : checkedAt
                    ? copy.checked(time.format(new Date(checkedAt)))
                    : copy.neverChecked}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11"
                loading={checking.busy}
                onClick={() => checking.run(check)}
              >
                {copy.check}
              </Button>
              {checking.error ? (
                <span role="alert" className="text-admin-error">
                  {checking.error}
                </span>
              ) : null}
            </div>
            {changes ? (
              <Button
                size="sm"
                className="min-h-11"
                onClick={(e) => setOpen({ link: null, opener: e.currentTarget })}
              >
                {copy.add}
              </Button>
            ) : null}
          </>
        }
      />
      {open && changes ? (
        <LinkForm
          link={open.link}
          links={links}
          role={role}
          changes={changes}
          opener={open.opener}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
