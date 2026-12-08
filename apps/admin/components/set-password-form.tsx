"use client";

import { Button, TextField } from "@autoverse/ui";
import Link from "next/link";
import { useActionState } from "react";
import { setPassword, type SetPasswordState } from "../app/set-password/actions";
import { MIN_PASSWORD_LENGTH, setPasswordCopy as copy } from "../lib/copy";
import { FormMessage } from "./form-message";

const initial: SetPasswordState = { error: null, saved: false };

export function SetPasswordForm() {
  const [state, action, pending] = useActionState(setPassword, initial);
  if (state.saved) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-base">
          {copy.saved}
        </p>
        <Link className="admin-link text-sm" href="/">
          {copy.backHome}
        </Link>
      </div>
    );
  }
  return (
    <form className="flex flex-col gap-4" action={action}>
      <TextField
        label={copy.password}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        aria-required
      />
      <TextField
        label={copy.confirm}
        name="confirm"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD_LENGTH}
        aria-required
      />
      <FormMessage message={state.error} />
      <Button type="submit" loading={pending}>
        {copy.submit}
      </Button>
    </form>
  );
}
