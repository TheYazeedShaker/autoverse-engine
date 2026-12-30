"use client";

import { Button, CopyButton } from "@autoverse/ui";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Badge } from "../leads/badge";
import type { BadgeTone } from "../leads/lead-words";
import { linksCopy as copy } from "./copy";
import {
  emailHref,
  GROUPS,
  matches,
  maySend,
  shortUrl,
  stateOf,
  whatsAppHref,
  type Group,
  type StaffLink,
  type State,
} from "./model";

// The links, by what they are for, with one search over all of them. A link that is down can't be copied or
// sent from here, and one for the team can't be sent.

const TONES: Record<State, BadgeTone> = {
  works: "success",
  unchecked: "neutral",
  password: "info",
  sign_in: "info",
  failing: "warning",
  offline: "neutral",
};
const language = new Intl.DisplayNames("en", { type: "language" });
const number = new Intl.NumberFormat("en");
const BUTTON = "min-h-11 max-md:w-full";

/** A number of links that live on another page: never typed here again. */
export interface OwnLinks {
  group: Group;
  label: string;
  note: string;
  href: string;
  go: string;
}

export function LinkList({
  links,
  own,
  top,
  onEdit,
}: {
  links: readonly StaffLink[];
  own: readonly OwnLinks[];
  /** Beside the search: when they were checked, and Add for who may. */
  top: ReactNode;
  onEdit?: (link: StaffLink, opener: HTMLElement) => void;
}) {
  const [text, setText] = useState("");
  const found = links.filter((l) => matches(l, text));
  const id = useId();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="sr-only">
          {copy.search}
        </label>
        <input
          id={id}
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={copy.search}
          className="border-fg-muted bg-field text-on-field text-dense placeholder:text-on-field-muted focus-visible:outline-admin-focus min-h-11 w-full rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 md:w-80"
        />
        {top}
      </div>
      <p role="status" className="sr-only">
        {text ? `${found.length} / ${links.length}` : ""}
      </p>
      {found.length === 0 ? (
        <p className="admin-card border-admin-line text-admin-ink-muted text-dense rounded-lg border px-4 py-4">
          {copy.noMatch}
        </p>
      ) : null}
      {GROUPS.map((group) => {
        const mine = found.filter((l) => l.group === group);
        const others = text ? [] : own.filter((o) => o.group === group);
        return mine.length + others.length === 0 ? null : (
          <GroupPanel key={group} group={group}>
            {mine.map((l) => (
              <Row key={l.id} link={l} onEdit={onEdit} />
            ))}
            {others.map((o) => (
              <li
                key={o.href}
                className="border-admin-line flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-3"
              >
                <span className="min-w-0 flex-1 basis-64">
                  <b className="block">{o.label}</b>
                  <span className="text-admin-ink-muted">{o.note}</span>
                </span>
                <Button asChild size="sm" variant="secondary" className={BUTTON}>
                  <Link href={o.href} prefetch={false}>
                    {o.go}
                  </Link>
                </Button>
              </li>
            ))}
          </GroupPanel>
        );
      })}
    </>
  );
}

function GroupPanel({ group, children }: { group: Group; children: ReactNode }) {
  const id = useId();
  const note = copy.groupNotes[group];
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 rounded-lg border"
    >
      <div className="flex min-h-11 flex-wrap items-baseline gap-x-2 px-4 pt-3 pb-2">
        <h2 id={id} className="font-semibold">
          {copy.groups[group]}
        </h2>
        {note ? <span className="text-admin-ink-muted text-xs">{note}</span> : null}
      </div>
      <ul>{children}</ul>
    </section>
  );
}

function Row({
  link: l,
  onEdit,
}: {
  link: StaffLink;
  onEdit?: (link: StaffLink, opener: HTMLElement) => void;
}) {
  const state = stateOf(l);
  const held = state === "offline" || state === "failing" ? copy.hold[state] : null;
  const languages = l.languages.map((code) => language.of(code) ?? code).join(", ");
  const out = (href: string, label: string, className = BUTTON) => (
    <Button asChild size="sm" variant="secondary" className={className}>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${copy.nameOf(label, l.name)} (${copy.newTab})`}
      >
        {label}
      </a>
    </Button>
  );
  return (
    <li className="border-admin-line flex flex-wrap items-center gap-x-6 gap-y-3 border-t px-4 py-3">
      <div className="min-w-0 flex-1 basis-72">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {l.offline ? (
            <b>{l.name}</b>
          ) : (
            <a
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="admin-link inline-flex min-h-11 items-center font-semibold md:hidden"
            >
              {l.name}
              <span className="sr-only"> ({copy.newTab})</span>
            </a>
          )}
          {l.offline ? null : <b className="max-md:hidden">{l.name}</b>}
          <Badge tone={TONES[state]}>{copy.states[state]}</Badge>
        </p>
        <p>{l.purpose}</p>
        <p className="text-admin-ink-muted text-xs wrap-anywhere">
          {[copy.audience(l.audience), languages, shortUrl(l.url)].filter(Boolean).join(" · ")}
        </p>
        {held ? <p className="text-admin-warning text-xs font-semibold">{held}</p> : null}
        {maySend(l) && l.access === "password" ? (
          <p className="text-admin-ink-muted text-xs">{copy.password}</p>
        ) : null}
      </div>
      <p className="text-admin-ink-muted w-32 text-xs max-md:w-full md:text-end">
        {l.visits ? (
          <>
            <Link
              href={l.visits.href}
              prefetch={false}
              className="admin-link text-dense inline-flex min-h-11 items-center tabular-nums md:min-h-6"
            >
              {copy.visits(number.format(l.visits.count))}
            </Link>{" "}
            <span className="md:block">{copy.visitsNote}</span>
          </>
        ) : l.offline ? null : (
          copy.notCounted
        )}
      </p>
      <div className="grid grid-cols-3 gap-2 max-md:w-full md:flex md:w-[25.5rem] md:justify-end">
        {held ? null : (
          <CopyButton
            text={l.url}
            label={copy.copy}
            name={copy.nameOf(copy.copy, l.name)}
            className="max-md:w-full"
          />
        )}
        {l.offline ? null : out(l.url, copy.open, "min-h-11 max-md:hidden")}
        {maySend(l) ? (
          <>
            {out(whatsAppHref(l), copy.whatsapp)}
            {out(emailHref(l), copy.email)}
          </>
        ) : null}
        {onEdit ? (
          <Button
            size="sm"
            variant="ghost"
            className={BUTTON}
            aria-label={copy.nameOf(copy.edit, l.name)}
            onClick={(e) => onEdit(l, e.currentTarget)}
          >
            {copy.edit}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
