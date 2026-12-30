"use client";

import { Button } from "@autoverse/ui";
import { useState } from "react";
import type { ActionResult } from "../../lib/action-result";
import { linksCopy as copy } from "./copy";
import { LinkForm } from "./link-form";
import { LinkList, type OwnLinks } from "./link-list";
import { stateOf, type StaffLink } from "./model";

/** The page: what doesn't work, the search, the groups, and the form for who may change the links. */
export function LinksPage({
  links,
  own,
  checkedAt,
  check,
  save,
}: {
  links: readonly StaffLink[];
  own: readonly OwnLinks[];
  /** When they were last checked, in words. */
  checkedAt: string | null;
  check: () => void;
  /** Given only to who may change them. */
  save?: (id: string | null, form: FormData) => Promise<ActionResult>;
}) {
  const [open, setOpen] = useState<{ link: StaffLink | null; opener: HTMLElement } | null>(null);
  const failing = links.filter((l) => stateOf(l) === "failing").length;
  return (
    <>
      <LinkList
        links={links}
        own={own}
        onEdit={save ? (link, opener) => setOpen({ link, opener }) : undefined}
        top={
          <>
            <p className="text-admin-ink-muted text-dense flex flex-1 flex-wrap items-center gap-x-3">
              {failing > 0 ? <b className="text-admin-warning">{copy.toCheck(failing)}</b> : null}
              <span>{checkedAt ? copy.checked(checkedAt) : copy.neverChecked}</span>
              <Button size="sm" variant="ghost" className="min-h-11" onClick={check}>
                {copy.check}
              </Button>
            </p>
            {save ? (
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
      {open && save ? (
        <LinkForm
          link={open.link}
          after={links.filter((l) => l.group === (open.link?.group ?? "send") && l !== open.link)}
          save={(form) => save(open.link?.id ?? null, form)}
          opener={open.opener}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
