"use client";

import { Button, DenseTable, Icon, type DenseColumn } from "@autoverse/ui";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ROLE_LABELS, STAFF_AREAS } from "../../lib/auth/roles";
import { initials } from "../../lib/shell/initials";
import { profileCopy } from "../profile/copy";
import { ChangeName } from "./change-name";
import { ChangeRole } from "./change-role";
import { ConfirmAction } from "./confirm-action";
import type { RoleAreas, StaffAction, StaffUser } from "./contract";
import { actionCopy, changeRoleCopy, usersCopy as copy } from "./copy";
import { displayName } from "./display-name";
import { InviteUser } from "./invite-user";
import type { StaffList } from "./read-users";

type PersonAction = Exclude<StaffAction, "invite">;
type Offered = PersonAction | "change_name";
type Open = { opener: HTMLElement | null } & (
  { kind: "invite" } | { kind: "person"; action: Offered; user: StaffUser }
);

// The staff list and its actions, as the approved design's "Users" panel. What a person may do is
// decided by the server; `canManage` only decides what is offered. Nobody is offered an action on
// themself, so an owner can't lock themself out, and the one acting is always an owner who stays.
export function UsersPanel({
  users,
  accounts,
  areas,
  canManage,
  ready,
  canName = false,
}: {
  users: readonly StaffUser[];
  /** Whether the sign-in accounts came too; "missing": the database can't change a role either. */
  accounts: StaffList["accounts"];
  /** What each role can do; null when it couldn't be read. */
  areas: RoleAreas | null;
  /** The signed-in person is an owner. */
  canManage: boolean;
  /** staff-admin is deployed and has its settings. */
  ready: boolean;
  /** May set somebody's name: who may change Staff. */
  canName?: boolean;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState("");
  const off = users.filter((u) => !u.active).length;
  const pending = users.filter((u) => u.active && u.account?.pending).length;
  const close = () => setOpen(null);
  const done = (message: string) => {
    setOpen(null);
    setNotice(message);
  };
  const begin = (next: Open) => {
    setNotice("");
    setOpen(next);
  };
  const offered = canManage && ready;
  // "/staff#<id>" is how the audit trail opens one person. The row is drawn twice (a table and cards), so
  // the one on screen is found here instead of by an id.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    [...document.querySelectorAll<HTMLElement>(`[data-person="${id}"]`)]
      .find((el) => el.offsetParent !== null)
      ?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <DenseTable
        title={copy.title}
        rows={users}
        columns={[...columns(areas), ...(accounts === "ok" ? [LAST_ACTIVE] : [])]}
        pageSize={100}
        footer="paged"
        rowKey={(u) => u.id}
        empty={copy.empty}
        filters={
          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:flex-1">
            <p className="text-admin-ink-muted text-dense tabular-nums">
              {copy.counts(users.length - off - pending, pending, off)}
            </p>
            {canManage ? (
              <Button
                leadingIcon={Plus}
                size="sm"
                className="min-h-11"
                disabled={!ready}
                onClick={(event) => begin({ kind: "invite", opener: event.currentTarget })}
              >
                {copy.invite}
              </Button>
            ) : null}
          </div>
        }
        rowActions={
          offered || canName
            ? (user) =>
                // An owner's name is an owner's to change, as the database has it.
                user.you || (user.role === "superadmin" && !canManage) ? null : (
                  <PersonActions
                    user={user}
                    canName={canName}
                    canManage={offered}
                    canChangeRole={accounts !== "missing"}
                    onChoose={(action, opener) => begin({ kind: "person", action, user, opener })}
                  />
                )
            : undefined
        }
      />
      <p role="status" className="text-admin-success text-dense font-medium">
        {notice}
      </p>
      {!canManage || !ready ? (
        <p className="text-admin-ink-muted text-dense">
          {canManage ? copy.notReady : copy.ownerOnly}
        </p>
      ) : accounts === "missing" ? (
        <p className="text-admin-ink-muted text-dense">{copy.roleChangeMissing}</p>
      ) : null}
      {accounts === "failed" ? (
        <p className="text-admin-warning text-dense">{copy.accountsFailed}</p>
      ) : null}
      {open?.kind === "invite" ? (
        <InviteUser areas={areas} opener={open.opener} onClose={close} onDone={done} />
      ) : null}
      {open?.kind === "person" && open.action === "change_role" ? (
        <ChangeRole
          user={open.user}
          areas={areas}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {open?.kind === "person" && open.action === "change_name" ? (
        <ChangeName user={open.user} opener={open.opener} onClose={close} onDone={done} />
      ) : null}
      {open?.kind === "person" && open.action !== "change_role" && open.action !== "change_name" ? (
        <ConfirmAction
          user={open.user}
          action={open.action}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
    </div>
  );
}

const PILL = "inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

const columns = (areas: RoleAreas | null): DenseColumn<StaffUser>[] => [
  {
    key: "user",
    header: copy.columns.user,
    cell: (u) => (
      <div
        data-person={u.id}
        tabIndex={-1}
        className="focus:outline-admin-focus flex scroll-mt-24 items-center gap-3 rounded-sm text-start focus:outline-2 focus:outline-offset-4"
      >
        <span
          aria-hidden="true"
          className={[
            "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
            u.you
              ? "bg-admin-ink text-admin-page"
              : u.active
                ? "border-admin-line-strong bg-admin-well border"
                : "border-admin-line-strong text-admin-ink-muted border border-dashed",
          ].join(" ")}
        >
          {initials(u.name ?? "")}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={u.active && u.name ? "break-words" : "text-admin-ink-muted break-words"}>
            {u.name ?? copy.noName}
          </span>
          {u.you || u.shortId || u.account?.email ? (
            <span className="text-admin-ink-muted text-xs font-normal wrap-anywhere">
              {[
                u.account?.email ?? (u.shortId ? copy.id(u.shortId) : null),
                u.you ? copy.you : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          ) : null}
        </span>
      </div>
    ),
  },
  {
    key: "role",
    header: copy.columns.role,
    cell: (u) => (
      <div className="flex flex-wrap items-center gap-x-3 max-md:justify-end">
        <span
          className={`${PILL} ${
            u.you
              ? "bg-admin-ink text-admin-page"
              : u.active
                ? "border-admin-line-strong border"
                : "border-admin-line-strong text-admin-ink-muted border"
          }`}
        >
          {ROLE_LABELS[u.role]}
        </span>
        {areas ? <Sees user={u} areas={areas} /> : null}
      </div>
    ),
  },
  {
    key: "status",
    header: copy.columns.status,
    cell: (u) =>
      u.active ? (
        <span className="text-admin-ink-muted">{copy.active}</span>
      ) : (
        <span className={`${PILL} bg-admin-warning-bg text-admin-warning`}>{copy.off}</span>
      ),
  },
];

/** What the person's role can do, as the table below says it: how much, and the areas when opened. */
function Sees({ user: u, areas }: { user: StaffUser; areas: RoleAreas }) {
  const { change, view } = areas[u.role];
  const line = "text-admin-ink-muted block text-xs";
  if (!u.active) return <span className={line}>{copy.sees.nothing}</span>;
  if (change.length + view.length === STAFF_AREAS.length)
    return <span className={line}>{copy.sees.everything}</span>;
  return (
    <details className="text-xs">
      <summary className="focus-visible:outline-admin-focus flex min-h-11 min-w-11 cursor-pointer items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 max-md:justify-end">
        {copy.sees.summary(change.length, view.length)}
      </summary>
      <span className="text-admin-ink-muted flex max-w-72 flex-col gap-1 pb-2">
        {change.length > 0 ? <span>{`${copy.sees.change}: ${change.join(", ")}`}</span> : null}
        {view.length > 0 ? <span>{`${copy.sees.view}: ${view.join(", ")}`}</span> : null}
      </span>
    </details>
  );
}

/** With the sign-in accounts: the design's last column. */
const LAST_ACTIVE: DenseColumn<StaffUser> = {
  key: "last-active",
  header: copy.columns.lastActive,
  kind: "number",
  cell: (u) =>
    u.account?.pending && u.active ? (
      <span className={`${PILL} bg-admin-warning-bg text-admin-warning`}>{copy.pending}</span>
    ) : (
      <span className="text-admin-ink-muted">{u.account?.lastActive ?? copy.never}</span>
    ),
};

function PersonActions({
  user,
  canName,
  canManage,
  canChangeRole,
  onChoose,
}: {
  user: StaffUser;
  canName: boolean;
  canManage: boolean;
  canChangeRole: boolean;
  onChoose: (action: Offered, opener: HTMLElement | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  // Someone switched off is switched on first: the other two would do nothing useful for them.
  // An invite is sent again only to someone who hasn't signed in, and only someone who has can have a
  // two-step sign-in to reset. When nobody knows which, both are offered and the server decides.
  const pending = user.account?.pending;
  const actions: Offered[] = [
    ...(canName ? (["change_name"] as const) : []),
    ...(canManage && canChangeRole ? (["change_role"] as const) : []),
    ...(canManage && user.active && pending !== false ? (["resend"] as const) : []),
    ...(canManage && user.active && pending !== true ? (["reset_totp"] as const) : []),
    ...(canManage ? ([user.active ? "switch_off" : "switch_on"] as const) : []),
  ];
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        ref={trigger}
        className="text-admin-ink-muted hover:text-admin-ink hover:bg-admin-well focus-visible:outline-admin-focus flex size-11 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none"
      >
        <Icon icon={MoreHorizontal} size="sm" label={copy.actionsFor(displayName(user))} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="border-admin-line bg-admin-panel text-admin-ink z-30 min-w-56 rounded-md border p-1 shadow-md"
        >
          {actions.map((action) => (
            <Menu.Item
              key={action}
              onSelect={() => onChoose(action, trigger.current)}
              className="text-dense data-[highlighted]:bg-admin-well flex min-h-11 cursor-pointer items-center rounded-sm px-3 outline-none select-none"
            >
              {action === "change_name"
                ? profileCopy.other.action
                : action === "change_role"
                  ? changeRoleCopy.label
                  : actionCopy[action].label}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
