"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "../link";
import { useRef } from "react";
import { shellCopy } from "../../lib/copy";
import { STAFF_ROUTES } from "../../lib/routes";

// The signed-in person's menu (top bar): their name and role, "Set a password", and Sign out. Radix
// DropdownMenu (the menu semantics, keyboard and focus are Radix's), not modal, so the page is never
// hidden from assistive technology while it is open. The button is named by its own (visually
// hidden) text: "Your account: <name>, <role>"; the initials are decoration. Sign out posts A3a's sign-out
// form, which sits outside the menu so it is still there while the menu closes. The name is the
// person's own, shown only to them.
export interface Person {
  name: string;
  role: string;
  initials: string;
}

const BUTTON =
  "focus-visible:outline-admin-focus flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2";

const Face = ({ name, role, initials }: Person) => (
  <>
    <span
      aria-hidden="true"
      className="bg-admin-ink text-admin-page flex size-8 items-center justify-center rounded-full text-xs font-semibold"
    >
      {initials}
    </span>
    <span className="sr-only">{`${shellCopy.accountMenu}: ${name}, ${role}`}</span>
  </>
);

/** Behind admin_profile: the same button opens "Your profile", which has the menu's two items and the rest. */
export const PersonLink = (person: Person) => (
  <Link href={STAFF_ROUTES.profile.path} prefetch={false} className={BUTTON}>
    <Face {...person} />
  </Link>
);

export function PersonMenu({ name, role, initials }: Person) {
  const signOut = useRef<HTMLFormElement>(null);
  const item =
    "text-dense data-[highlighted]:bg-admin-well flex min-h-11 cursor-pointer items-center rounded-sm px-3 outline-none select-none";
  return (
    <>
      <form ref={signOut} action="/sign-out" method="post" hidden />
      <Menu.Root modal={false}>
        <Menu.Trigger className={BUTTON}>
          <Face name={name} role={role} initials={initials} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={4}
            collisionPadding={8}
            className="border-admin-line bg-admin-panel text-admin-ink z-50 flex max-w-72 min-w-56 flex-col rounded-md border p-1 shadow-md"
          >
            <Menu.Label className="flex flex-col gap-1 px-3 py-2">
              <span className="text-dense font-semibold break-all">{name}</span>
              <span className="text-admin-ink-muted text-xs">{role}</span>
            </Menu.Label>
            <Menu.Separator className="bg-admin-line my-1 h-px" />
            <Menu.Item asChild className={item}>
              <Link href="/set-password" prefetch={false}>
                {shellCopy.setPassword}
              </Link>
            </Menu.Item>
            <Menu.Item className={item} onSelect={() => signOut.current?.requestSubmit()}>
              {shellCopy.signOut}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </>
  );
}
