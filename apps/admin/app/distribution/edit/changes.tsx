"use client";

import { Button, TextField } from "@autoverse/ui";
import { createContext, useContext, useState, type FormEvent, type ReactNode } from "react";
import { ActionDialog, ActionFooter } from "../../../components/action-dialog";
import { ConfirmAction } from "../../../components/confirm-action";
import { Choose, Notice, useDialog } from "../../catalogue/markets/parts";
import type { SiteState } from "../query";
import { changeWebsite } from "./actions";
import { sitesCopy as copy, sitesFailure } from "./copy";
import { offersFor, typedOffer, type Offer, type SiteLists, type Typed } from "./rules";

// Allowing and blocking a website, around the page's tables: one question at a time, whichever row or button it
// came from, and what was done said at the top. `lists` null: nothing is offered, and the page is as it was.

interface Changes {
  lists: SiteLists;
  begin: (what: Offer | "add", opener: HTMLElement) => void;
}
const Context = createContext<Changes | null>(null);

export function SiteChanges({ lists, children }: { lists: SiteLists | null; children: ReactNode }) {
  const { open, notice, begin, close, done } = useDialog<Offer | "add">();
  const opener = open?.opener ?? null;
  return (
    <Context.Provider value={lists && { lists, begin }}>
      {/* Beside the change wherever it was made: the lists are long. */}
      <div className="sticky top-[var(--av-sticky-top,0)] z-20 empty:hidden">
        {notice ? (
          <div className="admin-card border-admin-line rounded-lg border px-4 py-2">
            <Notice>{notice}</Notice>
          </div>
        ) : null}
      </div>
      {children}
      {open && lists ? (
        open.what === "add" ? (
          <Add
            lists={lists}
            opener={opener}
            onClose={close}
            onNext={(offer) => begin(offer, open.opener)}
          />
        ) : (
          <Ask
            offer={open.what}
            enforced={lists.enforced}
            opener={opener}
            onClose={close}
            onDone={done}
          />
        )
      ) : null}
    </Context.Provider>
  );
}

/** The buttons of one website's row; null when nothing can be changed here. */
export function useSiteActions() {
  const changes = useContext(Context);
  if (!changes) return null;
  return function actions(host: string, state: SiteState | null, opens: number | null = null) {
    return (
      <span className="flex flex-wrap justify-end gap-2">
        {offersFor(host, state, changes.lists, opens).map((offer) => (
          <Button
            key={offer.change}
            size="sm"
            variant="secondary"
            className="min-h-11 whitespace-nowrap"
            aria-label={copy.of(copy.verbs[offer.change], offer.website)}
            onClick={(e) => changes.begin(offer, e.currentTarget)}
          >
            {copy.verbs[offer.change]}
          </Button>
        ))}
      </span>
    );
  };
}

export function AddWebsite() {
  const changes = useContext(Context);
  return changes ? (
    <Button size="sm" className="min-h-11" onClick={(e) => changes.begin("add", e.currentTarget)}>
      {copy.add}
    </Button>
  ) : null;
}

function Ask({
  offer,
  enforced,
  opener,
  onClose,
  onDone,
}: {
  offer: Offer;
  enforced: boolean;
  opener: HTMLElement | null;
  onClose: () => void;
  onDone: (said: string) => void;
}) {
  const { change, website, was } = offer;
  return (
    <ConfirmAction
      title={copy.title(offer)}
      consequence={copy.consequence(offer, enforced)}
      label={copy.verbs[change]}
      unconfirmed={sitesFailure.unconfirmed}
      action={() => changeWebsite({ change, website, was })}
      opener={opener}
      onClose={onClose}
      onDone={() => onDone(copy.done(offer))}
    />
  );
}

/** A website by its name. What it does is asked in the same question as everywhere else. */
function Add({
  lists,
  opener,
  onClose,
  onNext,
}: {
  lists: SiteLists;
  opener: HTMLElement | null;
  onClose: () => void;
  onNext: (offer: Offer) => void;
}) {
  const [typed, setTyped] = useState("");
  const [what, setWhat] = useState<"allow" | "block">("allow");
  const [answer, setAnswer] = useState<Typed | null>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const read = typedOffer(what, typed, lists);
    if ("offer" in read) onNext(read.offer);
    else setAnswer(read);
  }
  return (
    <ActionDialog
      title={copy.addTitle}
      description={copy.addNote}
      busy={false}
      opener={opener}
      onClose={onClose}
    >
      <form method="post" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <TextField
          label={copy.website}
          hint={copy.websiteHint}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={typed}
          error={answer && "wrong" in answer ? copy.wrong[answer.wrong] : null}
          onChange={(e) => {
            setTyped(e.target.value);
            setAnswer(null);
          }}
        />
        <Choose
          label={copy.what}
          value={what}
          options={(["allow", "block"] as const).map((c) => ({
            value: c,
            label: copy.choices[c],
          }))}
          onChange={(v) => {
            setWhat(v === "block" ? "block" : "allow");
            setAnswer(null);
          }}
        />
        <ActionFooter
          error={null}
          busy={false}
          settled={false}
          label={copy.next}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
