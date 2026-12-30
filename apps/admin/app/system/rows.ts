// The tables' rows, as the browser gets them. model.ts makes them.

export type CheckState = "failing" | "working" | "unchecked";

export interface CheckRow {
  key: string;
  /** The Catalogue's car, when it has it. */
  id: string | null;
  name: string;
  under: string;
  /** null: which ones work now couldn't be read. */
  state: CheckState | null;
  days: ("good" | "bad" | "none")[];
  checks: number;
  failed: number;
  passed: number | null;
}

export interface AlertLine {
  id: number;
  level: "info" | "warning" | "bad";
  title: string;
  body: string | null;
  when: string;
  read: boolean;
}

export interface SignInRow {
  key: string;
  person: string;
  client: string | null;
  clientHref: string | null;
  from: string;
  when: string;
  status: "asks" | "fine" | "signedOut" | "signed_in" | "seen" | "refused" | "no_access";
}

export interface ClientRow {
  id: string;
  name: string;
  href: string | null;
  countries: string[];
  /** The same as codes, to change them. */
  codes: string[];
}

export interface QuestionLine {
  key: string;
  label: string;
  note: string;
  /** What names it when it is answered: nothing that says who. */
  ask: {
    at: string;
    flag: "country" | "many_refused" | "no_access";
    country: string | null;
  };
}

export interface ProblemLine {
  id: number;
  label: string;
  since: string;
}

/** An email address, as the database asks for it. */
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export interface RecipientRow {
  address: string;
  state: "on" | "off" | "left";
  about: string;
  /** As the read gave them, to send back with a change. */
  on: boolean;
  kinds: string[] | null;
}
