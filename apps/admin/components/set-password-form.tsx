"use client";

import { Button, TextField } from "@autoverse/ui";
import Link from "next/link";
import { startTransition, useActionState, type FormEvent } from "react";
import { setPassword, type SetPasswordState } from "../app/set-password/actions";
import { MIN_PASSWORD_LENGTH, setPasswordCopy as copy } from "../lib/copy";
import { FormMessage } from "./form-message";
import { NeedsScript } from "./needs-script";
import { usePageReady } from "./use-page-ready";

const initial: SetPasswordState = { error: null, saved: false };

export function SetPasswordForm() {
  const ready = usePageReady();
  const [state, save, pending] = useActionState(setPassword, initial);

  // Sent by the script, not as the form's own action: without it the browser would post to the action
  // with no origin (the admin's no-referrer policy), which Next refuses with a bare error page.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  }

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
    <form className="flex flex-col gap-4" method="post" onSubmit={onSubmit} noValidate>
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
      <NeedsScript />
      <Button type="submit" loading={pending} disabled={!ready}>
        {copy.submit}
      </Button>
    </form>
  );
}
