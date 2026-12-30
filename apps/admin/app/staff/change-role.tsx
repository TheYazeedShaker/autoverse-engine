"use client";

import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import { isPlatformRole, ROLE_LABELS } from "../../lib/auth/roles";
import { runStaffAction } from "./actions";
import type { RoleAreas, StaffUser } from "./contract";
import { changeRoleCopy as copy, failureCopy, inviteCopy } from "./copy";
import { displayName } from "./display-name";
import { RoleField } from "./role-field";

// Change one person's role: the role they have, the new one, and what it can do, before the button. A
// failure stays in the dialog, so it is never mistaken for success.
export function ChangeRole({
  user,
  areas,
  opener,
  onClose,
  onDone,
}: {
  user: StaffUser;
  areas: RoleAreas | null;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [role, setRole] = useState("");
  const [missing, setMissing] = useState(false);
  const name = displayName(user);
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.done(name, isPlatformRole(role) ? ROLE_LABELS[role] : "")),
    unconfirmed: failureCopy.unconfirmed,
  });
  return (
    <ActionDialog
      title={copy.title(name)}
      description={copy.description(ROLE_LABELS[user.role])}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        // Opened by the page's script, so it can't be sent before it.
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setMissing(!isPlatformRole(role));
          if (isPlatformRole(role))
            run(() => runStaffAction({ action: "change_role", input: { user_id: user.id, role } }));
        }}
      >
        <RoleField
          label={copy.role}
          areas={areas}
          except={user.role}
          value={role}
          onChange={setRole}
          error={missing && !role ? inviteCopy.roleRequired : undefined}
        />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.label}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
