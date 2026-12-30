"use client";

import { Checkbox, TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { useAction } from "../../components/use-action";
import type { ActionResult } from "../../lib/action-result";
import { NativeSelect } from "../leads/inbox/native-select";
import { linksCopy } from "./copy";
import { ACCESS, GROUPS, type StaffLink } from "./model";

const copy = linksCopy.form;
const LANGUAGES = ["en", "ar", "zh", "de", "es", "fr", "it"] as const;
const names = new Intl.DisplayNames("en", { type: "language" });

/** Add a link, or change one: the shared dialog, with this page's fields. */
export function LinkForm({
  link,
  after,
  save,
  opener,
  onClose,
}: {
  link: StaffLink | null;
  /** The other links of its group, for its place. */
  after: readonly { id: string; name: string }[];
  save: (form: FormData) => Promise<ActionResult>;
  opener: HTMLElement | null;
  onClose: () => void;
}) {
  const [languages, setLanguages] = useState<string[]>(link?.languages ?? ["en"]);
  const [offline, setOffline] = useState(link?.offline ?? false);
  const { busy, error, settled, run } = useAction({
    onDone: onClose,
    unconfirmed: "We don't know if it was saved. Look at the list before you try again.",
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(() => save(form));
  };
  return (
    <ActionDialog
      title={link ? copy.editTitle(link.name) : copy.addTitle}
      description={copy.description}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={submit} noValidate>
        <TextField label={copy.name} name="name" defaultValue={link?.name} autoComplete="off" />
        <TextField
          label={copy.url}
          name="url"
          type="url"
          hint={copy.urlHint}
          defaultValue={link?.url}
          autoComplete="off"
        />
        <TextField label={copy.purpose} name="purpose" defaultValue={link?.purpose} />
        <TextField
          label={copy.audience}
          name="audience"
          hint={copy.audienceHint}
          defaultValue={link?.audience}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <NativeSelect
            showLabel
            label={copy.group}
            name="group"
            defaultValue={link?.group ?? "send"}
            options={GROUPS.map((g) => ({ value: g, label: linksCopy.groups[g] }))}
          />
          <NativeSelect
            showLabel
            label={copy.place}
            name="after"
            defaultValue=""
            options={[
              { value: "", label: "First" },
              ...after.map((l) => ({ value: l.id, label: `After ${l.name}` })),
            ]}
          />
        </div>
        <NativeSelect
          showLabel
          label={copy.access}
          name="access"
          defaultValue={link?.access ?? "open"}
          options={ACCESS.map((a) => ({ value: a, label: copy.accessOptions[a] }))}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{copy.languages}</legend>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 sm:grid-cols-3">
            {LANGUAGES.map((code) => (
              <Checkbox
                key={code}
                name={`language-${code}`}
                label={names.of(code)}
                checked={languages.includes(code)}
                onCheckedChange={(on) =>
                  setLanguages((l) => (on ? [...l, code] : l.filter((c) => c !== code)))
                }
              />
            ))}
          </div>
        </fieldset>
        <Checkbox
          name="offline"
          label={copy.offline}
          checked={offline}
          onCheckedChange={setOffline}
        />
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
