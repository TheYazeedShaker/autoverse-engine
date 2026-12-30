"use client";

import { Button, TextField } from "@autoverse/ui";
import { useRef, useState, type FormEvent } from "react";
import { FormMessage } from "../../components/form-message";
import { useAction } from "../../components/use-action";
import { MAX_NAME, validName } from "../staff/invite-rules";
import { setOwnName } from "./actions";
import { nameFailure, profileCopy } from "./copy";

const copy = profileCopy.name;

/** The person's own name. Without one, the field already holds the current admin's, so Save is enough. */
export function NameForm({ name, suggested }: { name: string | null; suggested: string | null }) {
  const [value, setValue] = useState(name ?? suggested ?? "");
  const [wrong, setWrong] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const { busy, error, settled, run } = useAction({
    onDone: () => setSaved(true),
    unconfirmed: nameFailure.unconfirmed,
  });
  const typed = value.trim();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = typed === "" ? copy.required : validName(typed) ? null : copy.invalid;
    setWrong(found);
    if (found) {
      field.current?.focus();
      return;
    }
    run(() => setOwnName({ name: typed, expected_name: name }));
  };
  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      className="flex max-w-md flex-col gap-3 [--av-status-error:var(--av-admin-error)]"
    >
      <TextField
        ref={field}
        label={copy.label}
        name="name"
        autoComplete="name"
        maxLength={MAX_NAME}
        value={value}
        error={wrong}
        hint={
          name === null && suggested !== null && value === suggested ? copy.suggested : copy.hint
        }
        onChange={(event) => {
          setValue(event.target.value);
          setWrong(null);
          setSaved(false);
        }}
      />
      {error ? <FormMessage message={error} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        {settled ? null : (
          <Button type="submit" className="min-h-11" loading={busy} disabled={typed === name}>
            {copy.save}
          </Button>
        )}
        <p role="status" className="text-admin-success text-dense font-medium">
          {saved ? copy.saved : ""}
        </p>
      </div>
    </form>
  );
}
