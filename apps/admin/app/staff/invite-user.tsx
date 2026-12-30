"use client";

import { TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import { isPlatformRole } from "../../lib/auth/roles";
import { runStaffAction } from "./actions";
import type { RoleAreas } from "./contract";
import { failureCopy, inviteCopy as copy } from "./copy";
import { looksLikeEmail, validName } from "./invite-rules";
import { RoleField } from "./role-field";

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
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.sent),
    unconfirmed: failureCopy.unconfirmed,
  });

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
    run(() => runStaffAction({ action: "invite", input: { email, role, display_name: name } }));
  }

  return (
    <ActionDialog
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
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.submit}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
