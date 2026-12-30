import type { PlatformRole } from "@autoverse/types";

// The words of "Your profile", of the line that asks for a name, and of naming somebody else on Staff.

export const profileCopy = {
  title: "Your profile",
  off: "This page isn't switched on yet.",
  name: {
    title: "Your name",
    label: "Name",
    hint: "First and last name, as the team knows you",
    why: "It goes beside what you change, so the team can see who did what.",
    /** Beside the field that holds it. */
    suggested: "This is your name in the current admin. Save it to use it here too.",
    save: "Save",
    saved: "Saved.",
    required: "Enter your name.",
    invalid: "Use at most 120 characters, on one line.",
    notReady: "Your name can't be saved here yet.",
    failed: "Your name and email can't be loaded right now. Reload the page to try again.",
  },
  account: {
    title: "Your account",
    email: "Email",
    role: "Role",
    lastSignIn: "Last signed in",
    twoStep: "Two-step sign-in",
    twoStepOn: "On. You enter a code from your authenticator app when you sign in.",
    twoStepReset:
      "New phone? Ask an owner to reset it on Staff. You set it up again the next time you sign in.",
    theme: "Light or dark",
    password: "Set a password",
    signOut: "Sign out",
  },
  roles: {
    superadmin:
      "Runs the company in the admin. Opens and changes everything, and gives out access.",
    ops: "Runs the day to day: cars, brochures, clients, leads and the system.",
    sales: "Looks after leads and clients.",
    finance: "Looks after invoices, costs, plans and prices.",
    artist: "Works on the cars and their pictures.",
    tech: "Looks after the system, the cars and where they are shown.",
    advisor: "Reads most of the admin, the money included, and changes nothing.",
    marketing: "Works on the brochures and reads the figures.",
    hr: "Looks after the staff list.",
    read_only: "Reads most of the admin and changes nothing.",
  } satisfies Record<PlatformRole, string>,
  areas: {
    title: "What you can open",
    note: "Your role decides this. An owner can change your role.",
    change: "Open and change",
    view: "Open only",
    none: "None",
    failed: "What you can open can't be loaded right now.",
  },
  ask: {
    text: "Your name isn't set, so the team can't see who made your changes.",
    link: "Add your name",
  },
  other: {
    action: "Change name",
    title: (name: string) => `Change the name of ${name}`,
    description: "It goes beside what they do in the admin.",
    label: "Name",
    save: "Save",
    done: (name: string) => `Saved. The name is ${name} now.`,
    required: "Enter their name.",
  },
} as const;

export const nameFailure = {
  pageOff: "This is switched off. Nothing was changed.",
  notAllowed: "Your role can't change this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "That isn't a name we can keep. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  unconfirmed: "We couldn't confirm whether this was saved. Reload the page and look.",
} as const;
