import { Fragment } from "react";
import { count } from "../lib/commercial/words";
import { NameLink } from "./name-link";

export interface NamedClient {
  id: string;
  name: string;
  /** Beside the name, muted: "Trial". */
  note?: string | null;
}

const SHOWN = 8;

/** Clients in a line of text, each a link to its page when the person can open it. */
export function ClientLinks({ clients, linked }: { clients: NamedClient[]; linked: boolean }) {
  const more = clients.length - SHOWN;
  return (
    <>
      {clients.slice(0, SHOWN).map((c, i) => (
        <Fragment key={c.id}>
          {i > 0 ? ", " : null}
          <NameLink inLine name={c.name} href={linked ? `/clients?client=${c.id}` : null} />
          {c.note ? <span className="text-admin-ink-muted"> ({c.note})</span> : null}
        </Fragment>
      ))}
      {more > 0 ? `, and ${count(more)} more` : null}
    </>
  );
}
