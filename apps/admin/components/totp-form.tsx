"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { browserClient } from "../lib/auth/browser";
import type { SupabaseConfig } from "../lib/auth/config";
import { classifyAuthError } from "../lib/auth/errors";
import { signInCopy, totpCopy as copy } from "../lib/copy";
import { FormMessage } from "./form-message";
import { NeedsScript } from "./needs-script";
import { usePageReady } from "./use-page-ready";

// The TOTP step: the six-digit code that lifts the session to aal2 (ADR 0032). Staff keep the factors
// they have. Someone without one (a new account, or after a reset) sets one up here first: the QR
// code and key come from Supabase Auth at enrolment and are shown once, never stored by the admin.

interface Enrolment {
  factorId: string;
  qrCode: string;
  secret: string;
}

const CODE = /^\d{6}$/;

export function TotpForm({
  config,
  factorId,
  next,
}: {
  config: SupabaseConfig;
  /** The person's verified TOTP factor, or null when they need to set one up. */
  factorId: string | null;
  next: string;
}) {
  const ready = usePageReady();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const activeFactor = factorId ?? enrolment?.factorId ?? null;

  function fail(authError: unknown, rejected: string) {
    setPending(false);
    const failure = classifyAuthError(authError);
    if (failure === "rate_limited") window.location.assign("/too-many-attempts");
    else setError(failure === "unavailable" ? signInCopy.unavailable : rejected);
  }

  async function onEnrol() {
    setPending(true);
    setError(null);
    const mfa = browserClient(config).auth.mfa;
    // A set-up started earlier and never finished leaves an unverified factor; clear it first.
    const listed = await mfa.listFactors();
    if (listed.error) return fail(listed.error, signInCopy.unavailable);
    for (const factor of listed.data.all) {
      if (factor.factor_type === "totp" && factor.status !== "verified") {
        const removed = await mfa.unenroll({ factorId: factor.id });
        if (removed.error) return fail(removed.error, signInCopy.unavailable);
      }
    }
    const { data, error: enrolError } = await mfa.enroll({
      factorType: "totp",
      friendlyName: "Nmesis admin",
      issuer: "Nmesis",
    });
    if (enrolError || !data || data.type !== "totp") {
      return fail(enrolError, signInCopy.unavailable);
    }
    setEnrolment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
    setPending(false);
  }

  async function onVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s/g, "");
    if (!activeFactor) return;
    if (!CODE.test(code)) {
      setError(copy.fillCode);
      return;
    }
    setPending(true);
    setError(null);
    const { error: verifyError } = await browserClient(config).auth.mfa.challengeAndVerify({
      factorId: activeFactor,
      code,
    });
    if (verifyError) return fail(verifyError, copy.wrongCode);
    // aal2 now, in the cookies: the next request passes the guard.
    window.location.assign(next);
  }

  if (!activeFactor) {
    return (
      <div className="flex flex-col gap-4">
        <FormMessage message={error} />
        <NeedsScript />
        <Button type="button" onClick={onEnrol} loading={pending} disabled={!ready}>
          {copy.enrolStart}
        </Button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" method="post" onSubmit={onVerify} noValidate>
      {enrolment ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">{copy.enrolScan}</p>
          {/* The QR code is an SVG data URL from Supabase Auth (not a remote image), shown on a
              white tile to scan. */}
          <img
            src={enrolment.qrCode}
            alt={copy.qrAlt}
            className="bg-surface-white size-48 rounded-md p-2"
          />
          <p className="admin-muted text-sm">
            {copy.enrolSecret}{" "}
            <code className="text-fg break-all font-mono">{enrolment.secret}</code>
          </p>
        </div>
      ) : null}
      <TextField
        label={copy.code}
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        aria-required
        autoFocus
      />
      <FormMessage message={error} />
      <NeedsScript />
      <Button type="submit" loading={pending} disabled={!ready}>
        {copy.submit}
      </Button>
    </form>
  );
}
