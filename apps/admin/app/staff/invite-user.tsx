"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { FormMessage } from "../../components/form-message";
import { isPlatformRole } from "../../lib/auth/roles";
import type { RoleAreas } from "./contract";
import { inviteCopy as copy, usersCopy } from "./copy";
import { UsersDialog } from "./dialog";
import { looksLikeEmail, validName } from "./invite-rules";
import { RoleField } from "./role-field";
import { useStaffAction } from "./use-staff-action";

type Errors = { name?: string; email?: string; role?: string };

// Invite a person: name, work email, role, and what that role will be able to do, before anything is
// sent. Checked here for a clear message; the action, the function and the database check again.
export function InviteUser({
  areas,
  opener,
  onClose,
  onDone,
}: {
  areas: RoleAreas | null;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const [role, setRole] = useState("");
  const { busy, error, settled, run } = useStaffAction(() => onDone(copy.sent));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "")
      .trim()
      .toLowerCase();
    const found: Errors = {};
    if (!validName(name)) found.name = name ? copy.nameTooLong : copy.nameRequired;
    if (!looksLikeEmail(email)) found.email = copy.emailInvalid;
    if (!isPlatformRole(role)) found.role = copy.roleRequired;
    setErrors(found);
    const first = found.name ? "name" : found.email ? "email" : found.role ? "role" : null;
    if (first !== null || !isPlatformRole(role)) {
      const field = event.currentTarget.elements.namedItem(first ?? "role");
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    run({ action: "invite", input: { email, role, display_name: name } });
  }

  return (
    <UsersDialog
      title={copy.title}
      description={copy.description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={onSubmit} noValidate>
        <TextField
          label={copy.name}
          name="name"
          autoComplete="off"
          aria-required
          error={errors.name}
        />
        <TextField
          label={copy.email}
          name="email"
          type="email"
          autoComplete="off"
          aria-required
          error={errors.email}
        />
        <RoleField
          label={copy.role}
          areas={areas}
          value={role}
          onChange={setRole}
          error={errors.role}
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
              {copy.submit}
            </Button>
          )}
        </div>
      </form>
    </UsersDialog>
  );
}
