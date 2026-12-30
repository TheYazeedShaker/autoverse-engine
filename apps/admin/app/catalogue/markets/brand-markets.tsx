"use client";

import type { BrandMarkets } from "../read";
import { Button } from "@autoverse/ui";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { useAction } from "../../../components/use-action";
import { runMarketAction } from "./actions";
import type { MarketRequest } from "./contract";
import { marketsCopy as copy, marketsFailure } from "./copy";
import { COUNTRIES, LANGUAGES, type Language } from "./countries";
import { Choose, Hint, LINE, Notice, pickMarket, useDialog } from "./parts";

// A brand's markets: where its cars can be added. A market goes only when nothing belongs to it, and its line
// says what does. Its money can't be changed: every price there is in it.

const c = copy.brand;

export interface BrandMarket {
  market: string;
  name: string;
  currency: string;
  language: string;
  updatedAt: string;
  keeps: BrandMarkets["markets"][number]["kept_by"];
}
type Open = { kind: "add" } | { kind: "remove"; line: BrandMarket };

export function BrandMarketsPanel({
  brand,
  brandId,
  lines,
  names,
  canEdit,
}: {
  brand: string;
  brandId: string;
  lines: BrandMarket[];
  /** Every country on the list, by its code. */
  names: Record<string, string>;
  canEdit: boolean;
}) {
  const { open, notice, begin, close, done } = useDialog<Open>();
  const free = Object.keys(COUNTRIES)
    .filter((code) => !lines.some((l) => l.market === code))
    .map((market) => ({ market, name: names[market] ?? market }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return (
    <>
      {lines.length === 0 ? <p className="text-admin-ink-muted">{c.empty}</p> : null}
      <ul>
        {lines.map((line) => (
          <li key={line.market} className={LINE}>
            <span className="flex min-w-0 flex-1 basis-56 flex-col">
              <b className="font-semibold">{line.name}</b>
              <span className="text-admin-ink-muted">{`${line.currency} · ${line.language}`}</span>
              {canEdit && line.keeps.length > 0 ? (
                <span className="text-admin-ink-muted text-xs">
                  {`${c.keepsTitle} ${line.keeps.map((k) => c.keeps[k]).join(", ")}.`}
                </span>
              ) : null}
            </span>
            {canEdit && line.keeps.length === 0 ? (
              <Button
                size="sm"
                variant="secondary"
                className="min-h-11"
                aria-label={copy.removeOf(line.name)}
                onClick={(e) => begin({ kind: "remove", line }, e.currentTarget)}
              >
                {copy.remove}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Notice>{notice}</Notice>
      {!canEdit ? (
        <Hint>{copy.viewOnly}</Hint>
      ) : free.length > 0 ? (
        <div>
          <Button
            size="sm"
            className="min-h-11"
            onClick={(e) => begin({ kind: "add" }, e.currentTarget)}
          >
            {copy.add}
          </Button>
        </div>
      ) : (
        <Hint>{c.everywhere}</Hint>
      )}
      {open?.what.kind === "add" ? (
        <Add
          brand={brand}
          brandId={brandId}
          free={free}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {open?.what.kind === "remove" ? (
        <Remove
          brand={brand}
          brandId={brandId}
          line={open.what.line}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
    </>
  );
}

interface DialogProps {
  brand: string;
  brandId: string;
  opener: HTMLElement;
  onClose: () => void;
  onDone: (message: string) => void;
}

function Add({
  brand,
  brandId,
  free,
  opener,
  onClose,
  onDone,
}: DialogProps & { free: { market: string; name: string }[] }) {
  const [market, setMarket] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [missing, setMissing] = useState(false);
  const name = free.find((f) => f.market === market)?.name ?? "";
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.car.added(name)),
    unconfirmed: marketsFailure.unconfirmed,
  });
  return (
    <ActionDialog
      title={c.addTitle(brand)}
      description={c.addNote}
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
          setMissing(!market);
          if (market)
            run(() =>
              runMarketAction({
                action: "add_brand_market",
                input: { brand_id: brandId, market, language },
              } satisfies MarketRequest),
            );
        }}
      >
        <Choose
          label={copy.market}
          value={market}
          options={pickMarket(free)}
          onChange={setMarket}
          error={missing && !market ? copy.marketRequired : undefined}
        />
        <Choose
          label={c.language}
          value={language}
          options={LANGUAGES.map((l) => ({ value: l, label: c.languages[l] }))}
          onChange={(l) => setLanguage(l === "ar" ? "ar" : "en")}
        />
        {market ? <Hint>{c.money(COUNTRIES[market] ?? "")}</Hint> : null}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={copy.add}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function Remove({
  brand,
  brandId,
  line,
  opener,
  onClose,
  onDone,
}: DialogProps & { line: BrandMarket }) {
  return (
    <ConfirmAction
      title={c.removeTitle(brand, line.name)}
      consequence={c.removeNote(line.name)}
      label={copy.car.removeLabel}
      unconfirmed={marketsFailure.unconfirmed}
      action={() =>
        runMarketAction({
          action: "remove_brand_market",
          input: { brand_id: brandId, market: line.market, expected_updated_at: line.updatedAt },
        } satisfies MarketRequest)
      }
      opener={opener}
      onClose={onClose}
      onDone={() => onDone(copy.car.removed(line.name))}
    />
  );
}
