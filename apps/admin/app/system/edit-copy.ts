/** Every word of the System page's forms. */
export const editCopy = {
  people: {
    add: "Add an address",
    addTitle: "Add an address",
    edit: "Change",
    editName: (address: string) => `Change ${address}`,
    editTitle: "Change who gets alert emails",
    description: "Alert emails go to this address from the next alert.",
    address: "Email address",
    badAddress: "Write an email address, like name@example.com.",
    there: "This address is on the list already.",
    on: "Send alert emails to it",
    left: "This person asked to stop. Switching it on sends them emails again.",
    about: "About",
    every: "Everything",
    some: "Only what I choose",
    chooseOne: "Choose at least one.",
    save: "Save",
    remove: "Remove from the list",
    removeTitle: "Remove this address?",
    removeConsequence: (address: string) =>
      `${address} gets no more alert emails. If it is also in the server's own settings, it gets all of them again: switch it off instead.`,
    done: { added: "Added.", saved: "Saved.", removed: "Removed." },
  },
  kinds: {
    off: "Turn off",
    on: "Turn on",
    name: (what: string, kind: string) => `${what}: ${kind}`,
  },
  pause: {
    pause: "Pause all alert emails",
    change: "Change the pause",
    title: "Pause all alert emails",
    description:
      "Nobody gets an alert email while they are paused. Alerts still show in the admin.",
    until: "Last day of the pause",
    untilHint: "Leave it empty to pause until somebody turns them on.",
    badDay: "Choose today or a later day, at most a year away.",
    save: "Pause",
    resume: "Turn alert emails on",
    resumeTitle: "Turn alert emails on?",
    resumeConsequence: "Everybody on the list gets alert emails again, from the next alert.",
    done: { paused: "Paused.", resumed: "Alert emails are on." },
  },
  problems: {
    title: "Unusual activity",
    what: "What",
    since: "Since",
    act: "Answer",
    none: "Nothing unusual is open.",
    solve: "Solved",
    solveTitle: "Mark this as solved?",
    solveConsequence:
      "It is closed. If its cause is still there, a new one opens within a quarter of an hour. This can't be taken back.",
    away: "Put away",
    awayAll: (n: number) => `Put all ${n} away`,
    awayTitle: (n: number) => (n === 1 ? "Put this away?" : `Put ${n} away?`),
    awayConsequence: (n: number) =>
      n === 1
        ? "It leaves everybody's list and stays open. It closes by itself when the figures are normal again."
        : "They leave everybody's list and stay open. Each closes by itself when its figures are normal again.",
    backTitle: "Put away, still open",
    back: "Bring back",
    nameOf: (what: string, problem: string) => `${what}: ${problem}`,
    done: { solved: "Marked as solved.", away: "Put away.", back: "Back on the list." },
    failed: "What was put away couldn't be loaded.",
  },
  nGen: {
    fine: "It's fine",
    fineTitle: "Is this sign-in fine?",
    fineConsequence:
      "It leaves the list. N-Gen doesn't ask about this person and place again for 30 days.",
    signOut: "Sign out",
    signOutTitle: "Sign this person out?",
    signOutConsequence:
      "It ends every session they have in N-Gen, on every device. They can sign in again: to stop that, take them out of their company in the current admin.",
    countries: "Change",
    countriesName: (client: string) => `Change the countries of ${client}`,
    countriesTitle: (client: string) => `Where ${client} signs in from`,
    countriesDescription:
      "A sign-in from anywhere else is marked, never refused. With no country, nothing is asked about this client.",
    add: "Add a country",
    choose: "Choose a country",
    none: "Anywhere",
    drop: (country: string) => `Remove ${country}`,
    most: "That is as many as it holds.",
    save: "Save",
    done: { fine: "Marked as fine.", signedOut: "Signed out.", countries: "Saved." },
  },
  /** What is still done in today's admin when the forms are on. */
  elsewhere: {
    emails: "Send a test email ↗",
    settings: "Send a test email, or check the configurators now",
  },
} as const;

/** Why nothing was changed. */
export const systemFailure = {
  pageOff: "Changing things here is switched off. Nothing was changed.",
  notAllowed: "Your role can't change this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "Something in the form isn't right. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  unconfirmed:
    "We couldn't confirm whether this was saved. Close this and look at the page before trying again.",
} as const;
