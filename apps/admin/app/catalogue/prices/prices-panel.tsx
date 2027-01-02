"use client";

import { Button, TextField } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { Opener } from "../../analytics/parts";
import { useAction } from "../../../components/use-action";
import { Badge } from "../../leads/badge";
import { Choose, Hint, LINE, Notice, useDialog } from "../markets/parts";
import { runPriceAction } from "./actions";
import type { PriceRequest } from "./contract";
import { pricesCopy as copy, pricesFailure } from "./copy";
import { readPrice, type PriceErrors, type PriceForm } from "./rules";
import type { CarPricesView, Past, PriceLine, Source, Typed } from "./view";

// A car's price for each trim in each market, with where it was seen and every earlier one. For an owner or
// operations: setting it, changing it, removing it, and using an earlier one again.

const f = copy.form;
type Open =
  { kind: "set"; line: PriceLine; from: Typed | null } | { kind: "remove"; line: PriceLine };

export function PricesPanel({ view }: { view: CarPricesView }) {
  const { open, notice, begin, close, done } = useDialog<Open>();
  if (view.trims.length === 0) return <Hint>{copy.noTrims}</Hint>;
  if (view.trims.every((t) => t.lines.length === 0)) return <Hint>{copy.noMarkets}</Hint>;
  const may = view.maySetPrices;
  return (
    <>
      {view.trims.map((t) => (
        <section key={t.id} aria-label={t.name} className="flex min-w-0 flex-col">
          <h4 className="pb-2 font-semibold wrap-anywhere">{t.name}</h4>
          <ul>
            {t.lines.map((line) => (
              <li key={line.market} className={LINE}>
                <span className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="text-admin-ink-muted text-xs">{line.name}</span>
                  <Price line={line} />
                </span>
                {may ? (
                  <span className="flex flex-wrap gap-2">
                    {line.price || line.sold ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-11"
                        aria-label={
                          line.price
                            ? copy.changeOf(t.name, line.name)
                            : copy.setOf(t.name, line.name)
                        }
                        onClick={(e) =>
                          begin({ kind: "set", line, from: line.price }, e.currentTarget)
                        }
                      >
                        {line.price ? copy.change : copy.set}
                      </Button>
                    ) : null}
                    {line.price ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-11"
                        aria-label={copy.removeOf(t.name, line.name)}
                        onClick={(e) => begin({ kind: "remove", line }, e.currentTarget)}
                      >
                        {copy.remove}
                      </Button>
                    ) : null}
                  </span>
                ) : null}
                {line.past.length > 0 ? (
                  <History
                    line={line}
                    onAgain={
                      may && (line.price || line.sold)
                        ? (from, opener) => begin({ kind: "set", line, from }, opener)
                        : null
                    }
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Notice>{notice}</Notice>
      {may ? null : <Hint>{copy.viewOnly}</Hint>}
      {open?.what.kind === "set" ? (
        <Edit
          line={open.what.line}
          from={open.what.from}
          view={view}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {open?.what.kind === "remove" ? (
        <Remove
          line={open.what.line}
          published={view.published}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
    </>
  );
}

const Seen = ({ source, seen }: { source: Source | null; seen: string | null }) =>
  source || seen ? (
    <span className="text-admin-ink-muted flex flex-wrap items-center gap-x-2 text-xs">
      {seen ? copy.seen(seen) : null}
      {source ? (
        <a
          href={source.href}
          target="_blank"
          rel="noopener noreferrer"
          className="admin-link inline-flex min-h-11 min-w-11 items-center wrap-anywhere"
        >
          {source.host} <span aria-hidden="true">&nbsp;↗</span>
          <span className="sr-only">, in a new tab</span>
        </a>
      ) : null}
    </span>
  ) : null;

function Price({ line: { price, sold } }: { line: PriceLine }) {
  return (
    <>
      {price ? (
        <>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="font-semibold tabular-nums">{price.text}</b>
            {price.official ? null : <Badge tone="warning">{copy.history.unofficial}</Badge>}
          </span>
          <Seen source={price.source} seen={price.seen} />
          {price.official ? null : (
            <span className="text-admin-ink-muted text-xs">{copy.staffOnly}</span>
          )}
        </>
      ) : (
        <span className="text-admin-warning">{copy.none}</span>
      )}
      {sold ? null : <span className="text-admin-ink-muted text-xs">{copy.notSold}</span>}
    </>
  );
}

function History({
  line,
  onAgain,
}: {
  line: PriceLine;
  onAgain: ((from: Typed, opener: HTMLElement) => void) | null;
}) {
  const h = copy.history;
  const badge = (p: Past) =>
    p.official === null ? null : (
      <Badge tone={p.official ? "success" : "warning"}>
        {p.official ? h.official : h.unofficial}
      </Badge>
    );
  return (
    <details className="group basis-full">
      <summary className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 cursor-pointer items-center text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
        <Opener>
          {h.open(line.past.length)}
          <span className="sr-only">{h.ofLine(line.trim, line.name)}</span>
        </Opener>
      </summary>
      <ul aria-label={h.of(line.trim, line.name)}>
        {line.past.map((p) => (
          <li key={p.key} className={LINE}>
            <span className="flex min-w-0 flex-1 basis-56 flex-col">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="tabular-nums">{p.text}</span>
                {badge(p)}
              </span>
              <span className="text-admin-ink-muted text-xs">{p.set}</span>
              <Seen source={p.source} seen={p.seen} />
            </span>
            {onAgain && p.again ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={h.againOf(p.text)}
                onClick={(e) => p.again && onAgain(p.again, e.currentTarget)}
              >
                {h.again}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

interface DialogProps {
  line: PriceLine;
  opener: HTMLElement;
  onClose: () => void;
  onDone: (message: string) => void;
}

const KINDS = [
  { value: "amount", label: f.kinds.amount },
  { value: "request", label: f.kinds.request },
];
const OFFICIALS = [
  { value: "", label: f.choose },
  { value: "yes", label: f.officials.yes },
  { value: "no", label: f.officials.no },
];

/** Starts from the price that is there or an earlier one, with the day it was seen. `from` null: an empty form, for today. */
function Edit({
  line,
  from,
  view,
  opener,
  onClose,
  onDone,
}: DialogProps & { from: Typed | null; view: CarPricesView }) {
  const [form, setForm] = useState<PriceForm>({
    onRequest: from !== null && from.amount === null,
    amount: from?.amount == null ? "" : from.amount.toLocaleString("en"),
    // A price on request is nobody's figure, so whose the next one is has to be said.
    official: from?.amount == null || from.official === null ? "" : from.official ? "yes" : "no",
    link: from?.link ?? "",
    seen: from ? (from.day ?? "") : view.today,
  });
  const [errors, setErrors] = useState<PriceErrors>({});
  const put = (part: Partial<PriceForm>) => setForm((was) => ({ ...was, ...part }));
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.saved(line.trim, line.name)),
    unconfirmed: pricesFailure.unconfirmed,
  });
  return (
    <ActionDialog
      title={f.title(line.trim, line.name)}
      description={f.note}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        // Opened by the page's script, so it can't be sent before it.
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const read = readPrice(form, view.today);
          setErrors(read.errors ?? {});
          if (!read.values) return;
          const input = {
            trim_id: line.trimId,
            market: line.market,
            expected_updated_at: line.price?.at ?? null,
            ...read.values,
          };
          run(() => runPriceAction({ action: "set_trim_price", input } satisfies PriceRequest));
        }}
      >
        <Choose
          label={f.kind}
          value={form.onRequest ? "request" : "amount"}
          options={KINDS}
          onChange={(kind) => put({ onRequest: kind === "request" })}
        />
        {form.onRequest ? null : (
          <>
            <TextField
              label={f.amount(line.currency)}
              inputMode="decimal"
              autoComplete="off"
              value={form.amount}
              onChange={(e) => put({ amount: e.target.value })}
              error={errors.amount}
            />
            <Choose
              label={f.official}
              value={form.official}
              options={OFFICIALS}
              onChange={(v) => put({ official: v === "yes" || v === "no" ? v : "" })}
              error={errors.official}
            />
            <TextField
              label={form.official === "no" ? f.link : f.linkOptional}
              type="url"
              inputMode="url"
              autoComplete="off"
              maxLength={2048}
              value={form.link}
              onChange={(e) => put({ link: e.target.value })}
              error={errors.link}
            />
            <TextField
              label={f.seen}
              type="date"
              max={view.today}
              value={form.seen}
              onChange={(e) => put({ seen: e.target.value })}
              error={errors.seen}
            />
          </>
        )}
        {!view.published ? null : form.onRequest || form.official === "yes" ? (
          <Hint>{f.visible}</Hint>
        ) : line.price?.official && form.official === "no" ? (
          <Hint>{f.hidden}</Hint>
        ) : null}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={f.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function Remove({
  line,
  published,
  opener,
  onClose,
  onDone,
}: DialogProps & { published: boolean }) {
  const at = line.price?.at;
  if (!at) return null;
  return (
    <ConfirmAction
      title={copy.removeTitle(line.trim, line.name)}
      consequence={`${copy.removeNote}${published && line.price?.official ? copy.removeSeen : ""}`}
      label={copy.removeLabel}
      unconfirmed={pricesFailure.unconfirmed}
      action={() =>
        runPriceAction({
          action: "remove_trim_price",
          input: { trim_id: line.trimId, market: line.market, expected_updated_at: at },
        } satisfies PriceRequest)
      }
      opener={opener}
      onClose={onClose}
      onDone={() => onDone(copy.removed(line.trim, line.name))}
    />
  );
}
