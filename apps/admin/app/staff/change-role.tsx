"use client";

import { Button } from "@autoverse/ui";
import { useState } from "react";
import { FormMessage } from "../../components/form-message";
import { isPlatformRole, ROLE_LABELS } from "../../lib/auth/roles";
import type { RoleAreas, StaffUser } from "./contract";
import { changeRoleCopy as copy, inviteCopy, usersCopy } from "./copy";
import { UsersDialog } from "./dialog";
import { displayName } from "./display-name";
import { RoleField } from "./role-field";
import { useStaffAction } from "./use-staff-action";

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
  const { busy, error, settled, run } = useStaffAction(() =>
    onDone(copy.done(name, isPlatformRole(role) ? ROLE_LABELS[role] : "")),
  );
  return (
    <UsersDialog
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
            run({ action: "change_role", input: { user_id: user.id, role } });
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
        <FormMessage message={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={busy}
            onClick={onClose}
          >
            {settled ? usersCopy.close : usersCopy.cancel}
          </Button>
          {settled ? null : (
            <Button type="submit" className="min-h-11" loading={busy}>
              {copy.label}
            </Button>
          )}
        </div>
      </form>
    </UsersDialog>
  );
}
