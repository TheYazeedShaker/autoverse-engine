"use client";

import { Button, TextField } from "@autoverse/ui";
import { useId, useState, type FormEvent } from "react";
import { FormMessage } from "../../components/form-message";
import { isPlatformRole, PLATFORM_ROLES, ROLE_LABELS } from "../../lib/auth/roles";
import { inviteCopy as copy, roleAccessCopy, usersCopy } from "./copy";
import { UsersDialog } from "./dialog";
import { looksLikeEmail, validName } from "./invite-rules";
import { areasFor } from "./role-access-data";
import { useStaffAction } from "./use-staff-action";

type Errors = { name?: string; email?: string; role?: string };

// Invite a person: name, work email, role, and what that role will be able to do, before anything is
// sent. Checked here for a clear message; the action, the function and the database check again.
export function InviteUser({
  opener,
  onClose,
  onDone,
}: {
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
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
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
        <RoleField value={role} onChange={setRole} error={errors.role} />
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

// A native select, drawn like TextField. The library's Select paints its list on the white surface in
// both themes, so in the dark theme it would be a white box; the native one follows the theme.
function RoleField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const id = useId();
  const access = isPlatformRole(value) ? areasFor(value) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-fg text-sm font-medium">
        {copy.role}
      </label>
      <select
        id={id}
        name="role"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-required
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-access${error ? ` ${id}-error` : ""}`}
        className={[
          "bg-field text-on-field focus-visible:outline-focus-ring h-12 w-full rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2",
          error ? "border-admin-error" : "border-fg-muted",
        ].join(" ")}
      >
        <option value="">{copy.chooseRole}</option>
        {PLATFORM_ROLES.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABELS[role]}
          </option>
        ))}
      </select>
      {error ? (
        <p id={`${id}-error`} className="text-admin-error text-xs font-medium">
          {error}
        </p>
      ) : null}
      <div id={`${id}-access`} aria-live="polite" className="text-admin-ink-muted text-xs">
        {value === "superadmin" ? (
          <p className="text-admin-warning font-medium">{copy.ownerWarning}</p>
        ) : access ? (
          <>
            {access.change.length > 0 ? (
              <p>{`${roleAccessCopy.change}: ${access.change.join(", ")}`}</p>
            ) : null}
            <p>{`${roleAccessCopy.view}: ${access.view.join(", ")}`}</p>
          </>
        ) : null}
      </div>
    </div>
  );
}
