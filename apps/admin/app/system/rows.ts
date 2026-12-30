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
}

export interface RecipientRow {
  address: string;
  state: "on" | "off" | "left";
  about: string;
}
