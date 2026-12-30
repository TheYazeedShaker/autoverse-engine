"use client";

import type { PlatformRole } from "@autoverse/types";
import { Button, Checkbox, TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import type { ActionResult } from "../../lib/action-result";
import { ROLE_LABELS } from "../../lib/auth/roles";
import { NativeSelect } from "../leads/inbox/native-select";
import type { HideLink, SaveLink } from "./contract";
import { linksCopy, linksFailure } from "./copy";
import { ACCESS, COUNTED, GROUPS, WEBSITE, type StaffLink } from "./model";

const copy = linksCopy.form;
const LANGUAGES = ["en", "ar", "zh", "de", "es", "fr", "it"];
const names = new Intl.DisplayNames("en", { type: "language" });
const OWNER = "superadmin";
const WHO = ["all", "some", "owner"] as const;
type Who = (typeof WHO)[number];
const LONGEST = { name: 80, url: 500, purpose: 200, audience: 80 };
type Field = keyof typeof LONGEST;

export interface LinkChanges {
  save: (input: SaveLink) => Promise<ActionResult>;
  hide: (input: HideLink) => Promise<ActionResult>;
}

const toggled = (all: readonly string[], one: string, on: boolean) =>
  on ? [...all, one] : all.filter((x) => x !== one);

/** Add a link, or change one: the shared dialog, with this page's fields. */
export function LinkForm({
  link,
  links,
  role,
  changes,
  opener,
  onClose,
}: {
  link: StaffLink | null;
  /** All of them, for its place in the group. */
  links: readonly StaffLink[];
  /** This person's: only the owner may keep a link from themselves. */
  role: PlatformRole;
  changes: LinkChanges;
  opener: HTMLElement | null;
  onClose: () => void;
}) {
  const [group, setGroup] = useState(link?.group ?? "send");
  const [languages, setLanguages] = useState(link?.languages ?? ["en"]);
  const [offline, setOffline] = useState(link?.offline ?? false);
  // The owner and this person always see it, so they aren't choices.
  const always = [OWNER, role];
  const chosen = (link?.roles ?? []).filter((r) => !always.includes(r));
  const [roles, setRoles] = useState<string[]>(chosen);
  const [who, setWho] = useState<Who>(
    !link?.roles ? "all" : link.roles.every((r) => r === OWNER) ? "owner" : "some",
  );
  const [errors, setErrors] = useState<Partial<Record<Field | "roles", string>>>({});
  const { busy, error, settled, run } = useAction({
    onDone: onClose,
    unconfirmed: linksFailure.unconfirmed,
  });
  // One that was typed in another language than the usual ones keeps it.
  const known = [...new Set([...LANGUAGES, ...languages])];
  const others = links.filter((l) => l.group === group && l.id !== link?.id);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const found: typeof errors = {};
    for (const [name, most] of Object.entries(LONGEST) as [Field, number][])
      if (!text(name)) found[name] = copy.required;
      else if (text(name).length > most) found[name] = copy.tooLong;
    if (!found.url && !WEBSITE.test(text("url"))) found.url = copy.urlInvalid;
    if (who === "some" && role === OWNER && roles.length === 0) found.roles = copy.rolesRequired;
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      const field = event.currentTarget.elements.namedItem(first);
      if (field instanceof HTMLElement) field.focus();
      return;
    }
    run(() =>
      changes.save({
        id: link?.id ?? null,
        group,
        name: text("name"),
        purpose: text("purpose"),
        audience: text("audience"),
        languages,
        url: text("url"),
        access: ACCESS.find((a) => a === text("access")) ?? "open",
        offline,
        roles:
          who === "all"
            ? null
            : who === "owner"
              ? [OWNER]
              : ([...new Set([...(role === OWNER ? [] : [role]), ...roles])] as SaveLink["roles"]),
        counted_as: COUNTED.find((c) => c === text("counted")) ?? null,
        after: text("after") || null,
        expected_updated_at: link?.updatedAt ?? null,
      }),
    );
  };
  const field = (name: Field, more?: { hint?: string; type?: string }) => (
    <TextField
      label={copy[name]}
      name={name}
      defaultValue={link?.[name]}
      autoComplete="off"
      aria-required
      error={errors[name]}
      {...more}
    />
  );
  return (
    <ActionDialog
      title={link ? copy.editTitle(link.name) : copy.addTitle}
      description={copy.description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={submit} noValidate>
        {field("name")}
        {field("url", { type: "url", hint: copy.urlHint })}
        {field("purpose")}
        {field("audience", { hint: copy.audienceHint })}
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect
            showLabel
            label={copy.group}
            value={group}
            onChange={(e) => setGroup(GROUPS.find((g) => g === e.target.value) ?? group)}
            options={GROUPS.map((g) => ({ value: g, label: linksCopy.groups[g] }))}
          />
          <NativeSelect
            showLabel
            // Another group has other places.
            key={group}
            label={copy.place}
            name="after"
            defaultValue=""
            options={[
              { value: "", label: link?.group === group ? copy.keepPlace : copy.last },
              { value: "first", label: copy.first },
              ...others.map((l) => ({ value: l.id, label: copy.after(l.name) })),
            ]}
          />
          <NativeSelect
            showLabel
            label={copy.access}
            name="access"
            defaultValue={link?.access ?? "open"}
            options={ACCESS.map((a) => ({ value: a, label: copy.accessOptions[a] }))}
          />
          <NativeSelect
            showLabel
            label={copy.counted}
            name="counted"
            defaultValue={link?.countedAs ?? ""}
            options={[
              { value: "", label: copy.notCounted },
              ...COUNTED.map((c) => ({ value: c, label: copy.countedAs[c] })),
            ]}
          />
        </div>
        <Choices
          legend={copy.languages}
          options={known.map((code) => [code, names.of(code) ?? code])}
          chosen={languages}
          onChange={setLanguages}
        />
        <Checkbox label={copy.offline} checked={offline} onCheckedChange={setOffline} />
        <NativeSelect
          showLabel
          label={copy.who}
          value={who}
          onChange={(e) => setWho(WHO.find((w) => w === e.target.value) ?? who)}
          options={WHO.filter((w) => w !== "owner" || role === OWNER).map((w) => ({
            value: w,
            label: copy.whoOptions[w],
          }))}
        />
        {who === "some" ? (
          <Choices
            legend={role === OWNER ? copy.rolesNote : copy.rolesNoteMine(ROLE_LABELS[role])}
            options={Object.entries(ROLE_LABELS).filter(([r]) => !always.includes(r))}
            chosen={roles}
            onChange={setRoles}
            error={errors.roles}
          />
        ) : null}
        {link ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 self-start"
            disabled={busy || settled}
            onClick={() =>
              run(() =>
                changes.hide({
                  id: link.id,
                  hidden: !link.hidden,
                  expected_updated_at: link.updatedAt,
                }),
              )
            }
          >
            {link.hidden ? copy.show : copy.hide}
          </Button>
        ) : null}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={link ? copy.save : copy.add}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function Choices({
  legend,
  options,
  chosen,
  onChange,
  error,
}: {
  legend: string;
  options: readonly (readonly [string, string])[];
  chosen: readonly string[];
  onChange: (chosen: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 sm:grid-cols-3">
        {options.map(([value, label]) => (
          <Checkbox
            key={value}
            label={label}
            checked={chosen.includes(value)}
            onCheckedChange={(on) => onChange(toggled(chosen, value, on))}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-admin-error text-xs">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
