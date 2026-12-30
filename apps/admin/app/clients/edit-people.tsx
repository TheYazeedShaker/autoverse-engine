"use client";

import { DenseTable, TextField, type DenseColumn } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { ConfirmAction } from "../../components/confirm-action";
import { useAction } from "../../components/use-action";
import { Hint, Notice, useDialog } from "../catalogue/markets/parts";
import { Badge } from "../leads/badge";
import { NativeSelect } from "../leads/inbox/native-select";
import { clientsFailure, editCopy } from "./edit-copy";
import { change, Small, type Opened } from "./edit-parts";
import type { ClientRole } from "./edit-read";
import { EMAIL } from "./edit-rules";

// A client's people in N-Gen: invited, asked again, given another role, removed. An email is never sent
// without the question first.

const copy = editCopy.people;
const unconfirmed = clientsFailure.unconfirmed;

export interface PersonRow {
  id: string;
  name: string | null;
  email: string | null;
  role: ClientRole;
  invited: boolean;
  /** Already written out; null when they never were. */
  last: string | null;
}
type Named = { id: string; name: string };
type Doing = { kind: "role" | "again" | "remove"; person: PersonRow };

const who = (p: PersonRow) => p.email ?? p.name ?? copy.unnamed;
const ROLES = (["owner", "creator", "viewer"] as const).map((value) => ({
  value,
  label: copy.roles[value],
}));

export function People({
  client,
  people,
  allowed,
  archived,
}: {
  client: Named;
  people: PersonRow[];
  /** Seats of the plan; null for no limit. */
  allowed: number | null;
  archived: boolean;
}) {
  const dialog = useDialog<Doing | null>();
  const open = dialog.open;
  const full = allowed !== null && people.length >= allowed;
  const act = (p: PersonRow, kind: Doing["kind"], name: (who: string) => string, label: string) => (
    <Small name={name(who(p))} onClick={(o) => dialog.begin({ kind, person: p }, o)}>
      {label}
    </Small>
  );
  const columns: DenseColumn<PersonRow>[] = [
    {
      key: "person",
      header: copy.columns.person,
      cell: (p) => (
        <span className="flex min-w-0 flex-col">
          <span className="wrap-anywhere">{p.name ?? copy.unnamed}</span>
          {p.email ? (
            <span className="text-admin-ink-muted text-xs font-normal wrap-anywhere">
              {p.email}
            </span>
          ) : null}
        </span>
      ),
    },
    { key: "role", header: copy.columns.role, cell: (p) => copy.roles[p.role] },
    {
      key: "last",
      header: copy.columns.last,
      cell: (p) => (p.invited ? <Badge tone="info">{copy.invited}</Badge> : (p.last ?? copy.never)),
    },
  ];
  return (
    <div className="flex flex-col gap-3">
      <DenseTable
        title={copy.title}
        rows={people}
        columns={columns}
        rowKey={(p) => p.id}
        empty={copy.none}
        rowActions={(p) => (
          <span className="flex flex-wrap justify-end gap-2">
            {archived ? null : act(p, "role", copy.roleName, copy.roleButton)}
            {p.invited && !archived ? act(p, "again", copy.againName, copy.again) : null}
            {act(p, "remove", copy.removeName, copy.remove)}
          </span>
        )}
      />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <Notice>{dialog.notice}</Notice>
        {archived ? null : full ? (
          <Hint>{copy.full(allowed)}</Hint>
        ) : (
          <Small onClick={(o) => dialog.begin(null, o)}>{copy.invite}</Small>
        )}
      </div>
      {!open ? null : open.what === null ? (
        <InviteForm
          client={client}
          opener={open.opener}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.invited)}
        />
      ) : open.what.kind === "role" ? (
        <RoleForm
          client={client}
          open={{ what: open.what.person, opener: open.opener }}
          onClose={dialog.close}
          onDone={dialog.done}
        />
      ) : open.what.kind === "again" ? (
        <ConfirmAction
          title={copy.againTitle}
          consequence={copy.againConsequence(who(open.what.person))}
          label={copy.send}
          unconfirmed={unconfirmed}
          opener={open.opener}
          action={change({
            action: "resend",
            input: { organisation_id: client.id, user_id: open.what.person.id },
          })}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.again)}
        />
      ) : (
        <ConfirmAction
          title={copy.removeTitle}
          consequence={copy.removeConsequence(who(open.what.person), client.name)}
          label={copy.remove}
          unconfirmed={unconfirmed}
          opener={open.opener}
          action={change({
            action: "remove_client_person",
            input: {
              organisation_id: client.id,
              user_id: open.what.person.id,
              expected_role: open.what.person.role,
            },
          })}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.removed)}
        />
      )}
    </div>
  );
}

function RoleSelect({ role, onChange }: { role: ClientRole; onChange: (r: ClientRole) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <NativeSelect
        showLabel
        label={copy.role}
        value={role}
        onChange={(e) => onChange(ROLES.find((r) => r.value === e.target.value)?.value ?? role)}
        options={ROLES}
      />
      <Hint>{copy.roleHelp[role]}</Hint>
    </div>
  );
}

function InviteForm({
  client,
  opener,
  onClose,
  onDone,
}: {
  client: Named;
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ClientRole>("creator");
  const [bad, setBad] = useState<string>();
  const [asking, setAsking] = useState(false);
  const address = email.trim().toLowerCase();
  if (asking)
    return (
      <ConfirmAction
        title={copy.askTitle}
        consequence={copy.ask(address, client.name, copy.roles[role])}
        label={copy.send}
        unconfirmed={unconfirmed}
        opener={opener}
        action={change({
          action: "invite",
          input: { organisation_id: client.id, email: address, role },
        })}
        onClose={onClose}
        onDone={onDone}
      />
    );
  return (
    <ActionDialog
      title={copy.inviteTitle(client.name)}
      description={copy.inviteDescription}
      busy={false}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const right = EMAIL.test(address) && address.length <= 254;
          setBad(right ? undefined : editCopy.badEmail);
          if (right) setAsking(true);
          else (event.currentTarget.elements.namedItem("email") as HTMLElement | null)?.focus();
        }}
      >
        <TextField
          label={copy.email}
          name="email"
          type="email"
          autoComplete="off"
          aria-required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={bad}
        />
        <RoleSelect role={role} onChange={setRole} />
        <ActionFooter
          error={null}
          busy={false}
          settled={false}
          label={copy.next}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function RoleForm({
  client,
  open: { what: person, opener },
  onClose,
  onDone,
}: {
  client: Named;
  open: Opened<PersonRow>;
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const [role, setRole] = useState(person.role);
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.done.role),
    unconfirmed,
  });
  return (
    <ActionDialog
      title={copy.roleTitle}
      description={who(person)}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (role === person.role) onDone(editCopy.nothing);
          else
            run(
              change({
                action: "set_client_person_role",
                input: {
                  organisation_id: client.id,
                  user_id: person.id,
                  role,
                  expected_role: person.role,
                },
              }),
            );
        }}
      >
        <RoleSelect role={role} onChange={setRole} />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={editCopy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
