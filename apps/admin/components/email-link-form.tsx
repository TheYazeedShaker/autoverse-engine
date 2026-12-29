"use client";

import { Button, TextField } from "@autoverse/ui";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { browserClient, callbackUrl } from "../lib/auth/browser";
import type { SupabaseConfig } from "../lib/auth/config";
import { classifyAuthError } from "../lib/auth/errors";
import { FormMessage } from "./form-message";
import { NeedsScript } from "./needs-script";
import { usePageReady } from "./use-page-ready";

// One form, two uses: the emailed sign-in link, and the link to set a new password. Either way the
// answer is the same whether or not the email has an account. Links use PKCE: the code they carry is
// exchanged on /auth/callback with a verifier this browser keeps, so a link only works here.

export interface EmailLinkCopy {
  email: string;
  submit: string;
  sent: string;
  sentNote?: string;
  back: string;
  fillEmail: string;
}

export function EmailLinkForm({
  config,
  next,
  kind,
  copy,
  unavailable,
}: {
  config: SupabaseConfig;
  next: string;
  kind: "sign_in" | "recovery";
  copy: EmailLinkCopy;
  unavailable: string;
}) {
  const ready = usePageReady();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    if (!email) {
      setError(copy.fillEmail);
      return;
    }
    setPending(true);
    setError(null);
    const auth = browserClient(config).auth;
    const { error: authError } =
      kind === "sign_in"
        ? await auth.signInWithOtp({
            email,
            // Never creates an account: staff accounts exist already.
            options: { shouldCreateUser: false, emailRedirectTo: callbackUrl(next) },
          })
        : await auth.resetPasswordForEmail(email, { redirectTo: callbackUrl("/set-password") });
    setPending(false);
    const failure = authError ? classifyAuthError(authError) : null;
    if (failure === "rate_limited") {
      window.location.assign("/too-many-attempts");
      return;
    }
    if (failure === "unavailable") {
      setError(unavailable);
      return;
    }
    // Sent, or refused for an unknown email: the same answer.
    setSent(true);
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="text-base">
          {copy.sent}
          {copy.sentNote ? ` ${copy.sentNote}` : ""}
        </p>
        <Link className="admin-link text-sm" href="/sign-in">
          {copy.back}
        </Link>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" method="post" onSubmit={onSubmit} noValidate>
      <TextField
        label={copy.email}
        name="email"
        type="email"
        autoComplete="username"
        aria-required
      />
      <FormMessage message={error} />
      <NeedsScript />
      <Button type="submit" loading={pending} disabled={!ready}>
        {copy.submit}
      </Button>
      <Link className="admin-link text-sm" href="/sign-in">
        {copy.back}
      </Link>
    </form>
  );
}
