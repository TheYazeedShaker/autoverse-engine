"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState } from "react";
import { Ask, type DialogProps } from "../../../components/ask-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { Notice, useDialog } from "../../catalogue/markets/parts";
import { publishBrochure, takeDownBrochure } from "./actions";
import { LENGTHS, oneCopy as copy, oneFailure, tooLong } from "./copy";
import type { Step } from "./shape";
import { dayOf, momentOf, priceWords, quoted, type One } from "./view";

// What is done to a brochure's page. Each dialog keeps the page as it was when it opened, so what is published is what
// was looked at: the action refuses anything else.

const seen = (of: One) => ({ ...of.ids, expected_updated_at: of.updatedAt });

/** What the client agreed to, asked once for a client and a country. */
function useAgreement(needed: boolean, today: string) {
  const [typed, setTyped] = useState({ by: "", on: "", kept: "" });
  const a = copy.agreement;
  const [by, kept] = [typed.by.trim(), typed.kept.trim()];
  const wrong = {
    by: by.length < 2 ? a.missing : by.length > LENGTHS.by ? tooLong.by : null,
    on: !typed.on ? a.missing : typed.on > today ? a.notYet : null,
    kept: kept.length < 3 ? a.missing : kept.length > LENGTHS.kept ? tooLong.kept : null,
  };
  const set = (name: keyof typeof typed) => (value: string) =>
    setTyped((now) => ({ ...now, [name]: value }));
  return {
    wrong: needed && Object.values(wrong).some(Boolean),
    input: {
      agreed_by: needed ? by : null,
      agreed_on: needed ? typed.on : null,
      agreement_kept_at: needed ? kept : null,
    },
    fields: (tried: boolean) =>
      needed ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="text-dense mb-1 font-semibold">{a.title}</legend>
          <p className="text-admin-ink-muted text-sm">{a.why}</p>
          <TextField
            label={a.by}
            autoComplete="off"
            value={typed.by}
            error={tried ? wrong.by : null}
            onChange={(e) => set("by")(e.target.value)}
          />
          <TextField
            label={a.on}
            type="date"
            max={today}
            value={typed.on}
            error={tried ? wrong.on : null}
            onChange={(e) => set("on")(e.target.value)}
          />
          <TextField
            label={a.kept}
            autoComplete="off"
            placeholder={a.keptHint}
            value={typed.kept}
            error={tried ? wrong.kept : null}
            onChange={(e) => set("kept")(e.target.value)}
          />
        </fieldset>
      ) : null,
  };
}

function PublishForm({
  of: now,
  today,
  back,
  ...dialog
}: DialogProps & { of: One; today: string; back?: { version: number; at: string } }) {
  const [of] = useState(now);
  const agreement = useAgreement(of.needsAgreement, today);
  const words = back ? copy.putBack : copy.publish;
  const buying = back ? null : of.onPage;
  return (
    <Ask
      confirm
      title={back ? copy.putBack.title(momentOf(back.at)) : copy.publish.title(of.car)}
      description={words.note}
      label={words.label}
      unconfirmed={oneFailure.publishUnknown}
      wrong={agreement.wrong}
      action={() =>
        publishBrochure({
          ...seen(of),
          ...agreement.input,
          ...(back
            ? { action: "put_back", fingerprint: null, version: back.version }
            : { action: "publish", fingerprint: of.fingerprint, version: null }),
        })
      }
      {...dialog}
    >
      {(tried) => (
        <>
          {buying && buying.says.length > 0 ? (
            <p className="bg-admin-warning-bg text-admin-warning text-dense rounded-md px-3 py-2">
              {copy.publish.says(quoted(buying.says))}
            </p>
          ) : null}
          {buying && buying.prices.length > 0 ? (
            <ul className="text-dense">
              {buying.prices.map((p) => (
                <li key={p.trim} className="flex justify-between gap-4">
                  <span>{p.trim}</span>
                  <span className="tabular-nums">{priceWords(p.amount, buying.currency)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {agreement.fields(tried)}
        </>
      )}
    </Ask>
  );
}

type What = "publish" | "offline" | "earlier";

/** `today`: Cairo's day, from the server. */
export function BrochureForms({ of, today }: { of: One; today: string }) {
  const { open, notice, begin, close, done } = useDialog<What>();
  const button = (what: What, label: string, primary = false) => (
    <Button
      size="sm"
      variant={primary ? "primary" : "secondary"}
      className="min-h-11"
      onClick={(e) => begin(what, e.currentTarget)}
    >
      {label}
    </Button>
  );
  const dialog = (what: What) =>
    open?.what === what && {
      opener: open.opener,
      onClose: close,
      onDone: () => done(copy[what].done),
    };
  const down = (offline: boolean) => () =>
    takeDownBrochure({ ...seen(of), offline, page_brand: offline ? of.pageBrand : null });
  const [publish, offline, earlier] = [dialog("publish"), dialog("offline"), dialog("earlier")];
  return (
    <>
      {of.may.publish || of.may.earlier || of.may.offline ? (
        <div className="flex flex-wrap gap-2">
          {of.may.publish
            ? button("publish", of.published ? copy.publish.again : copy.publish.button, true)
            : null}
          {of.may.earlier ? button("earlier", copy.earlier.button) : null}
          {of.may.offline ? button("offline", copy.offline.button) : null}
        </div>
      ) : null}
      <Notice>{notice}</Notice>
      {publish ? <PublishForm of={of} today={today} {...publish} /> : null}
      {offline ? (
        <ConfirmAction
          title={copy.offline.title(of.car)}
          consequence={copy.offline.note}
          label={copy.offline.label}
          unconfirmed={oneFailure.unconfirmed}
          action={down(true)}
          {...offline}
        />
      ) : null}
      {earlier ? (
        <ConfirmAction
          title={copy.earlier.title}
          consequence={copy.earlier.note}
          label={copy.earlier.label}
          unconfirmed={oneFailure.unconfirmed}
          action={down(false)}
          {...earlier}
        />
      ) : null}
    </>
  );
}

/** Who did what, newest first; an older version has the way back to it. */
export function BrochureHistory({
  of,
  today,
  steps,
}: {
  of: One;
  today: string;
  steps: readonly Step[];
}) {
  const { open, notice, begin, close, done } = useDialog<{ version: number; at: string }>();
  const h = copy.history;
  return (
    <div className="flex flex-col gap-2 px-4 py-2">
      <Notice>{notice}</Notice>
      <ol className="divide-admin-line divide-y">
        {steps.map((s, i) => (
          <li
            key={`${s.at} ${s.version ?? i}`}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
          >
            <span className="flex min-w-0 flex-col">
              <span className="break-words">{h.did[s.action](s.by ?? h.somebody)}</span>
              <span className="text-admin-ink-muted text-xs">
                {[
                  momentOf(s.at),
                  s.from_at && h.firstShown(dayOf(s.from_at)),
                  s.current && h.current,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {of.may.putBack && s.version !== null && !s.current ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={h.putBackOf(momentOf(s.at))}
                onClick={(e) => begin({ version: s.version ?? 0, at: s.at }, e.currentTarget)}
              >
                {h.putBack}
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {open ? (
        <PublishForm
          of={of}
          today={today}
          back={open.what}
          opener={open.opener}
          onClose={close}
          onDone={() => done(copy.putBack.done)}
        />
      ) : null}
    </div>
  );
}
