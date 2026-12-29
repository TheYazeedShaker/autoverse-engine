import type { PlatformRole } from "@autoverse/types";
import { useId } from "react";
import { isPlatformRole, PLATFORM_ROLES, ROLE_LABELS } from "../../lib/auth/roles";
import type { RoleAreas } from "./contract";
import { inviteCopy as copy, roleAccessCopy } from "./copy";

// The choice of a role, with what it can do. A native select, drawn like TextField. The library's Select paints its list on the white surface in
// both themes, so in the dark theme it would be a white box; the native one follows the theme.
export function RoleField({
  label,
  areas,
  except,
  value,
  onChange,
  error,
}: {
  label: string;
  /** null: not known right now, so nothing is said about it. */
  areas: RoleAreas | null;
  /** A role not to offer: the one they have. */
  except?: PlatformRole;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const id = useId();
  const access = isPlatformRole(value) ? (areas?.[value] ?? null) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-fg text-sm font-medium">
        {label}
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
        {PLATFORM_ROLES.filter((role) => role !== except).map((role) => (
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
