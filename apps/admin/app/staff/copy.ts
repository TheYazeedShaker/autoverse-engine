import type { StaffAction } from "./contract";

// Every sentence of the Users page (A7b), in one place. Plain, short, and never a claim that
// something happened unless the staff-admin function said so.

export const usersCopy = {
  title: "Users",
  invite: "Invite user",
  counts: (active: number, pending: number, off: number) =>
    [
      `${active} active`,
      pending > 0 ? `${pending} ${pending === 1 ? "invite" : "invites"} pending` : null,
      off > 0 ? `${off} switched off` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  columns: {
    user: "User",
    role: "Role",
    status: "Status",
    lastActive: "Last active",
  },
  sees: {
    everything: "Sees and changes everything",
    nothing: "Sees nothing while switched off",
    summary: (change: number, view: number) =>
      [
        change > 0 ? `Changes ${change}` : null,
        view > 0 ? `${change > 0 ? "views" : "Views"} ${view}` : null,
      ]
        .filter(Boolean)
        .join(", ") + (change + view === 1 ? " area" : " areas"),
    change: "Change",
    view: "View",
  },
  pending: "invite pending",
  never: "never",
  accountsFailed: "Emails and last activity can't be loaded right now.",
  you: "you",
  noName: "Name not set",
  id: (short: string) => `ID ${short}`,
  active: "Active",
  off: "Switched off",
  actionsFor: (name: string) => `Actions for ${name}`,
  loading: "Loading the staff list…",
  empty: "There are no staff to show.",
  listFailed: "The staff list can't be loaded right now. Reload the page to try again.",
  roleChangeMissing: "Changing someone's role isn't available on this page yet.",
  ownerOnly: "Only an owner can invite people or change their access.",
  notReady:
    "Inviting people and changing their access isn't switched on yet. You can still read this page.",
  close: "Close",
  cancel: "Cancel",
} as const;

export const inviteCopy = {
  title: "Invite user",
  description:
    "They get an email that brings them here to sign in, set up two-step sign-in and choose a password.",
  name: "Name",
  email: "Work email",
  role: "Role",
  chooseRole: "Choose a role",
  submit: "Send invite",
  sent: "Invite sent.",
  nameRequired: "Enter their name.",
  nameTooLong: "Use at most 120 characters, on one line.",
  emailInvalid: "Enter a full email address.",
  roleRequired: "Choose a role.",
  ownerWarning: "An owner can open and change everything, including other people's access.",
} as const;

export interface ActionCopy {
  /** The menu item and the confirm button. */
  label: string;
  title: (name: string) => string;
  /** What will happen, before it does. */
  consequence: string;
  done: (name: string) => string;
}

export const changeRoleCopy = {
  label: "Change role",
  title: (name: string) => `Change the role of ${name}`,
  description: (role: string) =>
    `They are ${role} now. The new role applies the next time they open or save anything; they stay signed in.`,
  role: "New role",
  done: (name: string, role: string) => `${name} is ${role} now.`,
} as const;

export const actionCopy: Record<Exclude<StaffAction, "invite" | "change_role">, ActionCopy> = {
  resend: {
    label: "Resend invite",
    title: (name) => `Resend the invite to ${name}?`,
    consequence:
      "They get a new invite email. This only works for someone who hasn't signed in yet.",
    done: (name) => `Invite sent again to ${name}.`,
  },
  reset_totp: {
    label: "Reset two-step sign-in",
    title: (name) => `Reset two-step sign-in for ${name}?`,
    consequence:
      "They are signed out everywhere and set up a new authenticator app at their next sign-in. Check it is really them who asked: until they do, their password alone is enough to set up a new one.",
    done: (name) => `Two-step sign-in reset for ${name}.`,
  },
  switch_off: {
    label: "Switch off",
    title: (name) => `Switch off ${name}?`,
    consequence:
      "They are signed out everywhere and can't open the admin until an owner switches them back on. Nothing they made is deleted.",
    done: (name) => `${name} is switched off.`,
  },
  switch_on: {
    label: "Switch on",
    title: (name) => `Switch on ${name}?`,
    consequence: "They can sign in again, with the role they had.",
    done: (name) => `${name} is switched on.`,
  },
};

/** What the server action answers when nothing, or nothing certain, was done. */
export const failureCopy = {
  pageOff: "This page is switched off. Nothing was changed.",
  notAllowed: "Only an owner can do this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "That request isn't valid. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  twoStepAgain: "Two-step sign-in is needed again. Nothing was changed. Sign in again.",
  refused: "This was refused. Nothing was changed.",
  unconfirmed:
    "We couldn't confirm whether this happened. Close this and check the list before trying again.",
} as const;

export const roleAccessCopy = {
  title: "What each role can see",
  subtitle: "The same for every brand and market.",
  area: "Area",
  change: "Change",
  view: "View",
  none: "No access",
  failed: "What each role can see can't be loaded right now. Reload the page to try again.",
  rules: [
    "Amounts of money show only to Owner, Finance and Advisor, on every page.",
    "Only an owner invites people or gives out roles.",
  ],
} as const;
