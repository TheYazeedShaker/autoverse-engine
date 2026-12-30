"use client";

import { Button, TextField } from "@autoverse/ui";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { ConfirmAction } from "../../components/confirm-action";
import { useAction } from "../../components/use-action";
import { Hint, Notice, useDialog } from "../catalogue/markets/parts";
import { NativeSelect } from "../leads/inbox/native-select";
import type { ClientsRequest } from "./contract";
import { clientsFailure, editCopy } from "./edit-copy";
import { change, changed, Notes, Small, textsOf, type Opened } from "./edit-parts";
import type { ClientToEdit } from "./edit-read";
import { EMAIL } from "./edit-rules";

// The client itself: added, its details, archived and brought back.

const copy = editCopy.client;
const unconfirmed = clientsFailure.unconfirmed;
type Fields = Extract<ClientsRequest, { action: "add_client" }>["input"];
type Details = Pick<ClientToEdit, "client" | "currency_fixed">;

export function AddClient() {
  const dialog = useDialog<null>();
  return (
    <>
      <Button size="sm" className="min-h-11" onClick={(e) => dialog.begin(null, e.currentTarget)}>
        {copy.add}
      </Button>
      {dialog.open ? (
        <DetailsForm open={dialog.open} onClose={dialog.close} onDone={dialog.done} />
      ) : null}
    </>
  );
}

export function EditDetails({ client, currency_fixed }: Details) {
  const dialog = useDialog<Details>();
  return (
    <div className="border-admin-line flex flex-wrap items-center justify-end gap-3 border-t px-4 py-2">
      <Notice>{dialog.notice}</Notice>
      <Small onClick={(o) => dialog.begin({ client, currency_fixed }, o)}>{copy.edit}</Small>
      {dialog.open ? (
        <DetailsForm open={dialog.open} onClose={dialog.close} onDone={dialog.done} />
      ) : null}
    </div>
  );
}

function DetailsForm({
  open: { what: was, opener },
  onClose,
  onDone,
}: {
  open: Opened<Details | null>;
  onClose: () => void;
  onDone: (notice: string) => void;
}) {
  const router = useRouter();
  const added = useRef<string>(undefined);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const { busy, error, settled, run } = useAction({
    onDone: () => {
      onDone(was ? copy.done.saved : copy.done.added);
      // Its brands and people come next, and they are on its own page.
      if (added.current) router.push(`/clients?client=${added.current}`);
    },
    unconfirmed,
  });
  const client = was?.client;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const { name, currency, billing_email, ...rest } = textsOf(form);
    const found: typeof errors = {};
    if (!name) found.name = copy.needsName;
    if (billing_email && !EMAIL.test(billing_email)) found.email = editCopy.badEmail;
    setErrors(found);
    const wrong = found.name ? "name" : found.email ? "billing_email" : null;
    if (wrong) (form.elements.namedItem(wrong) as HTMLElement | null)?.focus();
    if (wrong || !name) return;
    const now: Fields = {
      name,
      billing_email: billing_email ?? null,
      ...rest,
      ...(currency === "USD" || currency === "EGP" ? { currency } : {}),
    };
    if (!client) {
      run(async () => {
        const result = await change({ action: "add_client", input: now })();
        added.current = result.id;
        return result;
      });
      return;
    }
    const changes = changed(now, client);
    if (Object.keys(changes).length === 0) onDone(editCopy.nothing);
    else
      run(
        change({
          action: "update_client",
          input: {
            organisation_id: client.id,
            changes,
            expected_updated_at: client.updated_at,
          },
        }),
      );
  };
  return (
    <ActionDialog
      title={client ? copy.editTitle : copy.add}
      description={client ? copy.editDescription : copy.addDescription}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={submit} noValidate>
        <TextField
          label={copy.name}
          name="name"
          maxLength={160}
          defaultValue={client?.name}
          autoComplete="off"
          aria-required
          error={errors.name}
        />
        <TextField
          label={copy.nameAr}
          name="name_ar"
          maxLength={160}
          defaultValue={client?.name_ar ?? ""}
          autoComplete="off"
          dir="rtl"
          lang="ar"
        />
        <TextField
          label={copy.country}
          name="country"
          maxLength={60}
          defaultValue={client?.country ?? ""}
          autoComplete="off"
        />
        {was?.currency_fixed ? (
          <Hint>
            {copy.currency} {client?.currency}. {copy.currencyFixed}
          </Hint>
        ) : (
          <NativeSelect
            showLabel
            label={copy.currency}
            name="currency"
            defaultValue={client?.currency ?? "USD"}
            options={[
              { value: "USD", label: "USD" },
              { value: "EGP", label: "EGP" },
            ]}
          />
        )}
        <TextField
          label={copy.email}
          name="billing_email"
          type="email"
          maxLength={200}
          defaultValue={client?.billing_email ?? ""}
          autoComplete="off"
          error={errors.email}
        />
        {client?.notes_withheld ? (
          <Hint>{editCopy.hiddenNotes}</Hint>
        ) : (
          <Notes label={copy.notes} value={client?.notes ?? null} />
        )}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={client ? editCopy.save : copy.add}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

// ---- Archive and bring back

export function Archive({
  client,
  archived,
  waits,
}: {
  client: ClientToEdit["client"];
  archived: boolean;
  /** What comes first; empty when it can be archived now. */
  waits: ("contract" | "people")[];
}) {
  const words = editCopy.archive;
  const dialog = useDialog<ClientToEdit["client"]>();
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-3">
      <p className="text-admin-ink-muted">{archived ? words.archived : words.line}</p>
      <Notice>{dialog.notice}</Notice>
      {archived ? (
        <Small onClick={(o) => dialog.begin(client, o)}>{words.back}</Small>
      ) : waits.length > 0 ? (
        <div>
          <p>{words.first}</p>
          <ul className="list-disc ps-5">
            {waits.map((w) => (
              <li key={w}>{words.waits[w]}</li>
            ))}
          </ul>
        </div>
      ) : (
        <Small onClick={(o) => dialog.begin(client, o)}>{words.button}</Small>
      )}
      {dialog.open && archived ? (
        <ConfirmAction
          title={words.backQuestion(client.name)}
          consequence={words.backConsequence}
          label={words.back}
          unconfirmed={unconfirmed}
          opener={dialog.open.opener}
          action={change({
            action: "bring_back_client",
            input: {
              organisation_id: client.id,
              expected_updated_at: dialog.open.what.updated_at,
            },
          })}
          onClose={dialog.close}
          onDone={() => dialog.done(words.done.back)}
        />
      ) : dialog.open ? (
        <TypeToArchive
          client={dialog.open.what}
          opener={dialog.open.opener}
          onClose={dialog.close}
          onDone={() => dialog.done(words.done.archived)}
        />
      ) : null}
    </div>
  );
}

function TypeToArchive({
  client,
  opener,
  onClose,
  onDone,
}: {
  client: ClientToEdit["client"];
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  const words = editCopy.archive;
  const [wrong, setWrong] = useState<string>();
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  return (
    <ActionDialog
      confirm
      title={words.question(client.name)}
      description={words.consequence}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const field = event.currentTarget.elements.namedItem("typed") as HTMLInputElement;
          const typed = field.value.trim();
          const right = typed === client.name.trim();
          setWrong(right ? undefined : words.wrong);
          if (!right) field.focus();
          else
            run(
              change({
                action: "archive_client",
                input: {
                  organisation_id: client.id,
                  typed_name: typed,
                  expected_updated_at: client.updated_at,
                },
              }),
            );
        }}
      >
        <TextField
          label={words.type(client.name)}
          name="typed"
          autoComplete="off"
          aria-required
          error={wrong}
        />
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={words.button}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
