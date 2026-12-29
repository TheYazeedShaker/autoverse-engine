"use client";

import { Button, TextField } from "@autoverse/ui";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { browserClient, callbackUrl } from "../lib/auth/browser";
import type { SupabaseConfig } from "../lib/auth/config";
import { classifyAuthError } from "../lib/auth/errors";
import { signInCopy as copy } from "../lib/copy";
import { withNext } from "../lib/routes";
import { FormMessage } from "./form-message";
import { NeedsScript } from "./needs-script";
import { usePageReady } from "./use-page-ready";

// Password sign-in, and the way to the emailed link and Google. Every sign-in lands on the TOTP step
// next: a password alone (aal1) opens nothing. Google shows only when the server says it is on
// (ADMIN_GOOGLE_SIGNIN, lib/auth/google.ts); without it the button and its "or" go, and the emailed
// link keeps its place under the form.

export function SignInForm({
  config,
  next,
  google,
}: {
  config: SupabaseConfig;
  next: string;
  /** Offer "Continue with Google" (decided on the server). */
  google: boolean;
}) {
  const ready = usePageReady();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"password" | "google" | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!email || !password) {
      setError(copy.fillBoth);
      return;
    }
    setPending("password");
    setError(null);
    const { error: authError } = await browserClient(config).auth.signInWithPassword({
      email,
      password,
    });
    if (!authError) {
      window.location.assign(withNext("/sign-in/verify", next));
      return;
    }
    setPending(null);
    const failure = classifyAuthError(authError);
    if (failure === "rate_limited") window.location.assign("/too-many-attempts");
    else setError(failure === "unavailable" ? copy.unavailable : copy.wrongPassword);
  }

  async function onGoogle() {
    setPending("google");
    setError(null);
    // The browser leaves for Google; it comes back to /auth/callback with a code.
    const { error: authError } = await browserClient(config).auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl(next) },
    });
    if (authError) {
      setPending(null);
      setError(copy.unavailable);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <form className="flex flex-col gap-4" method="post" onSubmit={onSubmit} noValidate>
        <TextField
          label={copy.email}
          name="email"
          type="email"
          autoComplete="username"
          aria-required
        />
        <TextField
          label={copy.password}
          name="password"
          type="password"
          autoComplete="current-password"
          aria-required
        />
        <div className="flex justify-end text-sm">
          <Link className="admin-link" href={withNext("/sign-in/forgot", next)}>
            {copy.forgot}
          </Link>
        </div>
        <FormMessage message={error} />
        <NeedsScript />
        <Button
          type="submit"
          loading={pending === "password"}
          disabled={!ready || pending !== null}
        >
          {copy.submit}
        </Button>
      </form>
      {google ? <p className="admin-muted text-center text-sm">{copy.or}</p> : null}
      <div className="flex flex-col gap-3">
        {google ? (
          <Button
            type="button"
            variant="secondary"
            onClick={onGoogle}
            loading={pending === "google"}
            disabled={!ready || pending !== null}
          >
            {copy.google}
          </Button>
        ) : null}
        <Button asChild variant="secondary">
          <Link href={withNext("/sign-in/link", next)}>{copy.emailLink}</Link>
        </Button>
      </div>
      <p className="admin-muted text-center text-sm">{copy.footer}</p>
    </div>
  );
}
