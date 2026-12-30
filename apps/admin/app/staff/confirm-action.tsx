"use client";

import { ConfirmAction as Confirm } from "../../components/confirm-action";
import { runStaffAction } from "./actions";
import type { StaffAction, StaffUser } from "./contract";
import { actionCopy, failureCopy } from "./copy";
import { displayName } from "./display-name";

/** The question before a change to someone's access. */
export function ConfirmAction({
  user,
  action,
  opener,
  onClose,
  onDone,
}: {
  user: StaffUser;
  action: Exclude<StaffAction, "invite" | "change_role">;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const copy = actionCopy[action];
  const name = displayName(user);
  return (
    <Confirm
      title={copy.title(name)}
      consequence={copy.consequence}
      label={copy.label}
      unconfirmed={failureCopy.unconfirmed}
      action={() => runStaffAction({ action, input: { user_id: user.id } })}
      opener={opener}
      onClose={onClose}
      onDone={() => onDone(copy.done(name))}
    />
  );
}
