"use client";

import { Button } from "@autoverse/ui";
import { FormMessage } from "../../components/form-message";
import type { StaffAction, StaffUser } from "./contract";
import { actionCopy, usersCopy } from "./copy";
import { UsersDialog } from "./dialog";
import { displayName } from "./display-name";
import { useStaffAction } from "./use-staff-action";

// The question before every change to someone's access: who, what will happen, then the button. A
// failure stays in the dialog, so it is never mistaken for success.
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
  const { busy, error, settled, run } = useStaffAction(() => onDone(copy.done(name)));
  return (
    <UsersDialog
      confirm
      title={copy.title(name)}
      description={copy.consequence}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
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
          <Button
            type="button"
            className="min-h-11"
            loading={busy}
            onClick={() => run({ action, input: { user_id: user.id } })}
          >
            {copy.label}
          </Button>
        )}
      </div>
    </UsersDialog>
  );
}
