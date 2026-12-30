"use client";

import { TextField } from "@autoverse/ui";
import { useState, type FormEvent } from "react";
import { ActionDialog, ActionFooter } from "../../components/action-dialog";
import { ConfirmAction } from "../../components/confirm-action";
import { NameLink } from "../../components/name-link";
import { useAction } from "../../components/use-action";
import { Choose, Hint, Notice, useDialog } from "../catalogue/markets/parts";
import { clientsFailure, editCopy } from "./edit-copy";
import { change, changed, Notes, Small, textsOf, useMarket } from "./edit-parts";
import type { ClientToEdit } from "./edit-read";
import { EMAIL } from "./edit-rules";

// A client's brands: given, the market each opens under in N-Gen, who to write to, and taken off.

const copy = editCopy.brand;
const unconfirmed = clientsFailure.unconfirmed;
type Named = { id: string; name: string };
export type BrandToEdit = ClientToEdit["brands"][number] & {
  name: string;
  /** Its page in the Catalogue, for who can open it. */
  href: string | null;
  /** Where it is sold and opens, in words. */
  where: string;
};

export function AddBrand({ client, free }: { client: Named; free: Named[] }) {
  const dialog = useDialog<null>();
  return (
    <div className="border-admin-line flex flex-wrap items-center justify-end gap-3 border-t px-4 py-2">
      <Notice>{dialog.notice}</Notice>
      {free.length > 0 ? (
        <Small onClick={(o) => dialog.begin(null, o)}>{copy.add}</Small>
      ) : (
        <Hint>{copy.noFree}</Hint>
      )}
      {dialog.open ? (
        <GiveForm
          title={copy.addTitle(client.name)}
          label={copy.brand}
          missing={copy.chooseBrand}
          choices={free}
          pair={(brand) => ({ organisation_id: client.id, brand_id: brand })}
          opener={dialog.open.opener}
          onClose={dialog.close}
          onDone={() => dialog.done(copy.done.added)}
        />
      ) : null}
    </div>
  );
}

/** The same from the list: a brand nobody has, given to one of the clients. */
export function GiveBrand({
  brand,
  clients,
  opener,
  onClose,
  onDone,
}: {
  brand: Named;
  clients: Named[];
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <GiveForm
      title={copy.giveTitle(brand.name)}
      label={copy.client}
      missing={copy.chooseClient}
      choices={clients}
      pair={(client) => ({ organisation_id: client, brand_id: brand.id })}
      opener={opener}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function GiveForm({
  title,
  label,
  missing,
  choices,
  pair,
  opener,
  onClose,
  onDone,
}: {
  title: string;
  label: string;
  missing: string;
  choices: Named[];
  pair: (chosen: string) => { organisation_id: string; brand_id: string };
  opener: HTMLElement;
  onClose: () => void;
  onDone: () => void;
}) {
  const [chosen, setChosen] = useState("");
  const [bad, setBad] = useState<string>();
  const market = useMarket(null);
  const { busy, error, settled, run } = useAction({ onDone, unconfirmed });
  return (
    <ActionDialog
      title={title}
      description={copy.addDescription}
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
          setBad(chosen ? undefined : missing);
          const code = market.read();
          if (chosen && code !== undefined)
            run(change({ action: "add_client_brand", input: { ...pair(chosen), market: code } }));
        }}
      >
        <Choose
          label={label}
          value={chosen}
          onChange={setChosen}
          error={bad}
          options={[
            { value: "", label: copy.choose },
            ...choices.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
        {market.fields(chosen && pair(chosen).brand_id)}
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

type Doing = { kind: "market" | "contact" | "off"; brand: BrandToEdit };

/** Each brand with its three changes. An archived client only gives brands up. */
export function BrandActions({
  client,
  brands,
  archived,
}: {
  client: Named;
  brands: BrandToEdit[];
  archived: boolean;
}) {
  const dialog = useDialog<Doing>();
  const open = dialog.open;
  const forms = open && {
    client,
    brand: open.what.brand,
    opener: open.opener,
    onClose: dialog.close,
    onDone: dialog.done,
  };
  return (
    <div className="px-4 py-1">
      <Notice>{dialog.notice}</Notice>
      <ul aria-label="Change a brand" className="empty:hidden">
        {brands.map((brand) => (
          <li
            key={brand.brand_id}
            className="border-admin-line flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-2 last:border-b-0"
          >
            <span className="min-w-0 break-words">
              <b className="font-semibold">
                <NameLink name={brand.name} href={brand.href} />
              </b>
              <span className="text-admin-ink-muted block text-xs">{brand.where}</span>
              {brand.contact.contact_name || brand.contact.contact_email ? (
                <span className="text-admin-ink-muted block text-xs break-words">
                  {[brand.contact.contact_name, brand.contact.contact_email]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              ) : null}
            </span>
            <span className="flex flex-wrap gap-2">
              {archived ? null : (
                <>
                  <Small
                    name={copy.marketName(brand.name)}
                    onClick={(o) => dialog.begin({ kind: "market", brand }, o)}
                  >
                    {copy.marketButton}
                  </Small>
                  <Small
                    name={copy.contactName(brand.name)}
                    onClick={(o) => dialog.begin({ kind: "contact", brand }, o)}
                  >
                    {copy.contactButton}
                  </Small>
                </>
              )}
              <Small
                name={copy.offName(brand.name)}
                onClick={(o) => dialog.begin({ kind: "off", brand }, o)}
              >
                {copy.off}
              </Small>
            </span>
          </li>
        ))}
      </ul>
      {forms && open.what.kind === "market" ? <MarketForm {...forms} /> : null}
      {forms && open.what.kind === "contact" ? <ContactForm {...forms} /> : null}
      {forms && open.what.kind === "off" ? (
        <ConfirmAction
          title={copy.offTitle(forms.brand.name, client.name)}
          consequence={copy.offConsequence(
            forms.brand.name,
            client.name,
            forms.brand.studio_cars,
            forms.brand.picked,
          )}
          label={copy.off}
          unconfirmed={unconfirmed}
          opener={forms.opener}
          action={change({
            action: "take_off_client_brand",
            input: {
              organisation_id: client.id,
              brand_id: forms.brand.brand_id,
              expected_market: forms.brand.market,
            },
          })}
          onClose={forms.onClose}
          onDone={() => forms.onDone(copy.done.off)}
        />
      ) : null}
    </div>
  );
}

interface FormProps {
  client: Named;
  brand: BrandToEdit;
  opener: HTMLElement;
  onClose: () => void;
  onDone: (notice: string) => void;
}

function MarketForm({ client, brand, opener, onClose, onDone }: FormProps) {
  const market = useMarket(brand.market);
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.done.market),
    unconfirmed,
  });
  return (
    <ActionDialog
      title={copy.marketTitle(brand.name)}
      description={copy.marketDescription}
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
          const code = market.read();
          if (code === undefined) return;
          if (code === brand.market) onDone(editCopy.nothing);
          else
            run(
              change({
                action: "change_client_brand_market",
                input: {
                  organisation_id: client.id,
                  brand_id: brand.brand_id,
                  market: code,
                  expected_market: brand.market,
                },
              }),
            );
        }}
      >
        {market.fields(brand.brand_id)}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={editCopy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}

function ContactForm({ client, brand, opener, onClose, onDone }: FormProps) {
  const was = brand.contact;
  const [bad, setBad] = useState<string>();
  const { busy, error, settled, run } = useAction({
    onDone: () => onDone(copy.done.contact),
    unconfirmed,
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const now = textsOf(form);
    const wrong = now.contact_email && !EMAIL.test(now.contact_email);
    setBad(wrong ? editCopy.badEmail : undefined);
    if (wrong) {
      (form.elements.namedItem("contact_email") as HTMLElement | null)?.focus();
      return;
    }
    const changes = changed(now, was);
    if (Object.keys(changes).length === 0) onDone(editCopy.nothing);
    else
      run(
        change({
          action: "set_brand_contact",
          input: {
            organisation_id: client.id,
            brand_id: brand.brand_id,
            changes,
            expected_updated_at: was.updated_at,
          },
        }),
      );
  };
  return (
    <ActionDialog
      title={copy.contactTitle(brand.name)}
      description={copy.contactDescription}
      busy={busy}
      opener={opener}
      onClose={onClose}
    >
      <form className="flex flex-col gap-4" method="post" onSubmit={submit} noValidate>
        <TextField
          label={copy.person}
          name="contact_name"
          maxLength={160}
          defaultValue={was.contact_name ?? ""}
          autoComplete="off"
        />
        <TextField
          label={copy.email}
          name="contact_email"
          type="email"
          maxLength={200}
          defaultValue={was.contact_email ?? ""}
          autoComplete="off"
          error={bad}
        />
        {was.notes_withheld ? (
          <Hint>{editCopy.hiddenNotes}</Hint>
        ) : (
          <Notes label={editCopy.client.notes} value={was.notes} />
        )}
        <ActionFooter
          error={error}
          busy={busy}
          settled={settled}
          label={editCopy.save}
          onClose={onClose}
        />
      </form>
    </ActionDialog>
  );
}
