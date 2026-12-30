"use client";

import { Button } from "@autoverse/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FormMessage } from "../../../components/form-message";
import { useAction } from "../../../components/use-action";
import { Notice } from "../markets/parts";
import { changeSettings } from "./actions";
import { editCopy as copy, editFailure } from "./copy";
import { DraftContext, newDraft } from "./draft";
import { problems, realEdits, type Choices, type Edits, type Sections } from "./rules";

export interface Editing {
  brandKey: string;
  modelKey: string;
  fingerprint: string;
  sections: Sections;
  choices: Choices;
  /** The newest version there is; 0 for none. */
  seen: number;
}

/**
 * One tab's form. The changes stay until they are saved or undone, also when a save is refused. When the
 * live file has become another one meanwhile, they are shown on top of that one.
 */
export function SettingsForm({ of, children }: { of: Editing; children: ReactNode }) {
  const { sections, choices } = of;
  const form = useRef<HTMLFormElement>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [checked, setChecked] = useState(false);
  const [notice, setNotice] = useState("");
  const real = useMemo(() => realEdits(sections, edits), [sections, edits]);
  const count = Object.keys(real).length;
  const wrong = useMemo(() => problems(sections, real, choices), [sections, real, choices]);
  const { busy, error, settled, run } = useAction({
    onDone: () => {
      setEdits({});
      setChecked(false);
      setNotice(copy.saved);
    },
    unconfirmed: editFailure.unconfirmed,
  });

  const set = useCallback((place: string, value: Edits[string]) => {
    setNotice("");
    setEdits((all) => ({ ...all, [place]: value }));
  }, []);
  const draft = useMemo(
    () => newDraft(sections, edits, checked ? wrong : {}, set),
    [sections, edits, checked, wrong, set],
  );

  // Leaving with changes that aren't saved asks first, for what the browser can ask about.
  useEffect(() => {
    if (count === 0) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [count]);

  const save = () => {
    setChecked(true);
    const [first] = Object.keys(wrong);
    if (first) {
      const at = form.current?.querySelector<HTMLElement>(`[data-place="${CSS.escape(first)}"]`);
      (at?.matches("input") ? at : at?.querySelector<HTMLElement>("select, input"))?.focus();
      return;
    }
    const { brandKey, modelKey, fingerprint, seen } = of;
    run(() =>
      changeSettings({ action: "save", brandKey, modelKey, fingerprint, seen, edits: real }),
    );
  };

  const message = error ?? (checked && Object.keys(wrong).length > 0 ? copy.fix : null);
  return (
    <DraftContext.Provider value={draft}>
      <form
        ref={form}
        noValidate
        method="post"
        className="flex flex-col gap-4 [--av-status-error:var(--av-admin-error)]"
        onSubmit={(event) => {
          event.preventDefault();
          if (count > 0 && !busy && !settled) save();
        }}
      >
        {children}
        <div className="admin-card border-admin-line sticky bottom-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3">
          <div className="text-dense min-w-0 flex-1 basis-48">
            <p className={count > 0 ? "font-semibold" : "text-admin-ink-muted"}>
              {count > 0 ? copy.changes(count) : copy.nothing}
            </p>
            <Notice>{notice}</Notice>
            {message ? <FormMessage message={message} /> : null}
          </div>
          {count > 0 && !settled ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={busy}
              onClick={() => {
                setEdits({});
                setChecked(false);
              }}
            >
              {copy.cancel}
            </Button>
          ) : null}
          {settled ? null : (
            <Button type="submit" className="min-h-11" disabled={count === 0} loading={busy}>
              {copy.save}
            </Button>
          )}
        </div>
      </form>
    </DraftContext.Provider>
  );
}
