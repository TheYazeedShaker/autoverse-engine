"use client";

import { Button } from "@autoverse/ui";
import Link from "../../../components/link";
import { useState } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { useAction } from "../../../components/use-action";
import { runMarketAction } from "./actions";
import type { MarketRequest } from "./contract";
import { marketsCopy as copy, marketsFailure } from "./copy";
import { Choose, Hint, LINE, Notice, pickMarket, useDialog } from "./parts";
import { NONE } from "./none";
import type { CarMarketsView, MarketLine } from "./view";

// A car's markets: which configurator serves each, and for a person who may, adding one, changing what
// serves it and removing it. What keeps a market is said on its line, so nobody has to try.

const c = copy.car;
const idOf = (choice: string) => (choice === NONE ? null : choice);

type Open = { kind: "add" } | { kind: "change" | "remove"; line: MarketLine };

export function CarMarketsPanel({
  car,
  brandHref,
  view,
  canEdit,
}: {
  car: string;
  brandHref: string;
  view: CarMarketsView;
  canEdit: boolean;
}) {
  const { open, notice, begin, close, done } = useDialog<Open>();
  return (
    <>
      {view.lines.length === 0 ? <p className="text-admin-ink-muted">{c.empty}</p> : null}
      <ul>
        {view.lines.map((line) => (
          <li key={line.market} className={LINE}>
            <span className="flex min-w-0 flex-1 basis-56 flex-col">
              <b className="font-semibold">{line.name}</b>
              <span className="text-admin-ink-muted">{line.serves}</span>
              {canEdit
                ? line.keeps.map((why) => (
                    <span key={why} className="text-admin-ink-muted text-xs">
                      {why}
                    </span>
                  ))
                : null}
            </span>
            {canEdit ? (
              <span className="flex flex-wrap gap-2">
                {line.choices.length > 1 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-11"
                    aria-label={copy.changeOf(line.name)}
                    onClick={(e) => begin({ kind: "change", line }, e.currentTarget)}
                  >
                    {copy.change}
                  </Button>
                ) : null}
                {line.keeps.length === 0 ? (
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
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <Notice>{notice}</Notice>
      {!canEdit ? (
        <Hint>{copy.viewOnly}</Hint>
      ) : view.free.length > 0 ? (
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
        <p className="text-admin-ink-muted">
          {c.everywhere}{" "}
          <Link href={brandHref} className="admin-link inline-flex min-h-11 items-center">
            {c.brand}
          </Link>
        </p>
      )}
      {open?.what.kind === "add" ? (
        <Edit
          car={car}
          view={view}
          line={null}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {open?.what.kind === "change" ? (
        <Edit
          car={car}
          view={view}
          line={open.what.line}
          opener={open.opener}
          onClose={close}
          onDone={done}
        />
      ) : null}
      {open?.what.kind === "remove" ? (
        <Remove
          car={car}
          view={view}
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
  car: string;
  view: CarMarketsView;
  opener: HTMLElement;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Add a market (line: null), or change which configurator serves one. */
function Edit({
  car,
  view,
  line,
  opener,
  onClose,
  onDone,
}: DialogProps & { line: MarketLine | null }) {
  const [market, setMarket] = useState(line?.market ?? "");
  const [chosen, setChosen] = useState(line ? (line.configurator ?? NONE) : "");
  const [missing, setMissing] = useState(false);
  const free = view.free.find((f) => f.market === market);
  const choices = line?.choices ?? free?.choices ?? [];
  // Until somebody chooses, the likeliest: the market's own configurator, or the car's main one.
  const value = chosen || (choices[0]?.value ?? "");
  const name = line?.name ?? free?.name ?? "";
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(line ? c.changed(name) : c.added(name)),
    unconfirmed: marketsFailure.unconfirmed,
  });
  const shares = (view.busy[value] ?? []).some((code) => code !== market);
  const request = (): MarketRequest =>
    line
      ? {
          action: "set_car_market_configurator",
          input: {
            model_id: view.carId,
            market,
            expected_configurator_id: line.configurator,
            configurator_id: idOf(value),
          },
        }
      : {
          action: "add_car_market",
          input: { model_id: view.carId, market, configurator_id: idOf(value) },
        };
  return (
    <ActionDialog
      title={line ? c.changeTitle(car, name) : c.addTitle(car)}
      description={line ? c.changeNote : c.addNote}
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
          if (market) run(() => runMarketAction(request()));
        }}
      >
        {line ? null : (
          <Choose
            label={copy.market}
            value={market}
            options={pickMarket(view.free)}
            onChange={(code) => {
              setMarket(code);
              setChosen("");
            }}
            error={missing && !market ? copy.marketRequired : undefined}
          />
        )}
        {market ? (
          <Choose label={copy.configurator} value={value} options={choices} onChange={setChosen} />
        ) : null}
        {free?.fixed ? <Hint>{c.fixed}</Hint> : null}
        {market && shares ? <Hint>{c.shared}</Hint> : null}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={line ? c.save : copy.add}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function Remove({ car, view, line, opener, onClose, onDone }: DialogProps & { line: MarketLine }) {
  return (
    <ConfirmAction
      title={c.removeTitle(car, line.name)}
      consequence={`${c.removeNote(line.name)}${view.siteAsked ? "" : c.removeUnsure}`}
      label={c.removeLabel}
      unconfirmed={marketsFailure.unconfirmed}
      action={() =>
        runMarketAction({
          action: "remove_car_market",
          input: {
            model_id: view.carId,
            market: line.market,
            expected_configurator_id: line.configurator,
          },
        } satisfies MarketRequest)
      }
      opener={opener}
      onClose={onClose}
      onDone={() => onDone(c.removed(line.name))}
    />
  );
}
