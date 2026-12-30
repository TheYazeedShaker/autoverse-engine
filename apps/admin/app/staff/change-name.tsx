"use client";

import { TextField } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import { setStaffName } from "../profile/actions";
import { nameFailure, profileCopy } from "../profile/copy";
import type { StaffUser } from "./contract";
import { displayName } from "./display-name";
import { MAX_NAME, validName } from "./invite-rules";

const copy = profileCopy.other;

/** Another staff member's name, for who may change Staff. */
export function ChangeName({
  user,
  opener,
  onClose,
  onDone,
}: {
  user: StaffUser;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [value, setValue] = useState(user.name ?? "");
  const [wrong, setWrong] = useState<string | null>(null);
  const typed = value.trim();
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.done(typed)),
    unconfirmed: nameFailure.unconfirmed,
  });
  return (
    <ActionDialog
      title={copy.title(displayName(user))}
      description={copy.description}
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
          const found =
            typed === "" ? copy.required : validName(typed) ? null : profileCopy.name.invalid;
          setWrong(found);
          if (!found)
            run(() => setStaffName({ user_id: user.id, name: typed, expected_name: user.saved }));
        }}
      >
        <TextField
          label={copy.label}
          name="name"
          autoComplete="off"
          maxLength={MAX_NAME}
          value={value}
          error={wrong}
          onChange={(event) => {
            setValue(event.target.value);
            setWrong(null);
          }}
        />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
