"use client";

import { Icon } from "@autoverse/ui";
import * as Dialog from "@radix-ui/react-dialog";
import { Search as Glass } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { readPlaces } from "../../app/actions/search";
import { shellCopy } from "../../lib/copy";
import { findPlaces, type Place } from "../../lib/shell/search";

const copy = shellCopy.search;

/** Typing somewhere, or answering a dialog: "/" is then only a letter. */
const isBusy = (at: Element | null) =>
  (at instanceof HTMLElement &&
    (at.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(at.tagName))) ||
  document.querySelector("[role=dialog], [role=alertdialog], [role=menu]") !== null;

/**
 * Jump to a page, a brand or a car: from the top bar, with "/", or from the menu on a phone (`inMenu`). A
 * Radix Dialog holding a combobox, so the focus stays in the box while the arrows move through the list.
 * The brands and cars are read once, when it is first opened.
 */
export function Search({ pages, inMenu = false }: { pages: Place[]; inMenu?: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, load] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const found = findPlaces(pages, places ?? [], typed);
  const current = Math.min(at, found.length - 1);

  function change(next: boolean) {
    setOpen(next);
    if (!next) return;
    setTyped("");
    setAt(0);
    if (places || loading) return;
    setFailed(false);
    load(async () => {
      try {
        const read = await readPlaces();
        setPlaces(read);
        setFailed(read === null);
      } catch (err) {
        unstable_rethrow(err); // a redirect (signed out) is Next's to follow
        setFailed(true);
      }
    });
  }

  const show = useRef(change);
  useEffect(() => {
    show.current = change;
  });
  useEffect(() => {
    if (inMenu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.defaultPrevented || isBusy(document.activeElement)) return;
      event.preventDefault();
      show.current(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inMenu]);

  function move(by: number) {
    if (found.length === 0) return;
    const next = (current + by + found.length) % found.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Trigger
        className={
          inMenu
            ? "text-on-admin-muted hover:text-on-admin focus-visible:outline-on-admin text-dense mx-3 mt-3 flex min-h-11 items-center gap-3 rounded-md px-3 focus-visible:outline-2 focus-visible:outline-offset-2"
            : [
                "border-admin-line-strong text-admin-ink-muted hover:text-admin-ink bg-admin-panel text-dense",
                "flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border max-md:hidden lg:w-56 lg:justify-start lg:px-3",
                "focus-visible:outline-admin-focus focus-visible:outline-2 focus-visible:outline-offset-2",
              ].join(" ")
        }
      >
        <Icon icon={Glass} size="sm" />
        <span className={inMenu ? undefined : "max-lg:sr-only"}>{copy.open}</span>
        {inMenu ? null : (
          <kbd
            aria-hidden="true"
            className="border-admin-line ms-auto rounded-sm border px-1.5 text-xs max-lg:hidden"
          >
            /
          </kbd>
        )}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--av-glass-dark)]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="border-admin-line bg-admin-panel text-admin-ink text-dense fixed inset-x-4 top-4 z-50 mx-auto flex max-h-[calc(100dvh-2rem)] max-w-xl flex-col overflow-hidden rounded-lg border shadow-md md:top-20 md:max-h-[70dvh]"
        >
          <Dialog.Title className="sr-only">{copy.title}</Dialog.Title>
          <div className="border-admin-line flex items-center gap-3 border-b ps-4 pe-2">
            <Icon icon={Glass} size="sm" className="text-admin-ink-muted shrink-0" />
            <input
              type="search"
              role="combobox"
              aria-label={copy.title}
              aria-expanded={found.length > 0}
              aria-controls={`${id}-list`}
              aria-autocomplete="list"
              aria-activedescendant={found.length > 0 ? `${id}-${current}` : undefined}
              autoComplete="off"
              spellCheck={false}
              placeholder={copy.title}
              value={typed}
              onChange={(e) => {
                setTyped(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(e.key === "ArrowDown" ? 1 : -1);
                } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.click();
                }
              }}
              className="placeholder:text-admin-ink-muted min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            <Dialog.Close className="text-admin-ink-muted hover:text-admin-ink focus-visible:outline-admin-focus flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
              {copy.close}
            </Dialog.Close>
          </div>
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={copy.results}
            className="min-h-0 overflow-y-auto p-1 empty:hidden"
          >
            {found.map((p, i) => (
              <Link
                key={p.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === current}
                href={p.href}
                prefetch={false}
                tabIndex={-1}
                onPointerMove={() => setAt(i)}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center justify-between gap-3 rounded-sm px-3 py-1 ${i === current ? "bg-admin-well" : ""}`}
              >
                <span className="min-w-0 font-semibold break-words">{p.label}</span>
                <span className="text-admin-ink-muted shrink-0 text-xs">{p.note}</span>
              </Link>
            ))}
          </div>
          <p
            role="status"
            className={`px-4 text-xs ${failed ? "text-admin-error" : "text-admin-ink-muted"} ${loading || failed || found.length === 0 ? "py-3" : ""}`}
          >
            {failed ? copy.failed : loading ? copy.loading : found.length === 0 ? copy.none : ""}
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
