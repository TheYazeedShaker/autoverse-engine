import { plural } from "../../lib/commercial/words";

/** Every word of the Clients page's forms. */
const cars = (n: number) => plural(n, "car");

export const editCopy = {
  save: "Save",
  elsewhere:
    "To change a contract, what is paid for, or which cars N-Gen has, use the current admin.",
  nothing: "Nothing was changed.",
  hiddenNotes:
    "These notes mention an amount your role can't see, so they are hidden here and can't be changed.",
  badEmail: "Write an email address, like name@example.com.",
  failed:
    "What can be changed here couldn't be loaded, so nothing can be changed now. Reload the page to try again.",
  client: {
    add: "Add a client",
    addDescription: "It starts without a brand, a contract or people. You add those on its page.",
    edit: "Edit details",
    editTitle: "Edit the client's details",
    editDescription: "Only our team sees these.",
    name: "Name",
    needsName: "Write the client's name.",
    nameAr: "Name in Arabic",
    country: "Country",
    currency: "Billed in",
    currencyFixed: "Can't change once there has been a contract.",
    email: "Billing email",
    notes: "Notes",
    done: { added: "The client was added.", saved: "Saved." },
  },
  archive: {
    title: "Archive",
    line: "An archived client leaves the list. Nothing is deleted, and it can come back.",
    button: "Archive this client",
    question: (name: string) => `Archive ${name}?`,
    consequence:
      "It leaves the list of clients. Its brands, contracts, invoices and history stay, and you can bring it back.",
    type: (name: string) => `Type ${name} to archive it`,
    wrong: "That isn't the client's name.",
    first: "Before it can be archived:",
    waits: {
      contract: "End its contract.",
      people: "Remove its people, on the AI Studio tab.",
    },
    back: "Bring it back",
    backQuestion: (name: string) => `Bring ${name} back?`,
    backConsequence:
      "It is on the list of clients again. It gets no contract or people back: you add those again.",
    archived: "This client is archived. Bring it back to change it.",
    done: { archived: "Archived.", back: "It is back on the list." },
  },
  list: {
    archived: (n: number) => `${plural(n, "archived client")}`,
    only: "Only archived clients.",
    none: "No client is archived.",
  },
  brand: {
    add: "Add a brand",
    addTitle: (client: string) => `Give ${client} a brand`,
    addDescription:
      "Its cars open in N-Gen for everybody at the client, within ten minutes. If their cars are chosen one by one, none opens by itself.",
    brand: "Brand",
    client: "Client",
    choose: "Choose…",
    chooseBrand: "Choose a brand.",
    chooseClient: "Choose a client.",
    noFree: "Every brand has a client already. Take it off the other client first.",
    give: "Give to a client",
    giveTitle: (brand: string) => `Give ${brand} to a client`,
    giveName: (brand: string) => `Give to a client: ${brand}`,
    market: "Opens under, in N-Gen",
    noMarket: "Global (no market)",
    other: "Another market…",
    code: "Market code",
    codeHint: "2 to 12 small letters, like eg or uae.",
    badCode: "Write 2 to 12 small letters. It can't be global, internal or company.",
    marketButton: "Market",
    marketName: (brand: string) => `Market: ${brand}`,
    marketTitle: (brand: string) => `The market ${brand} opens under`,
    marketDescription:
      "It is part of the brand's address in N-Gen. A link somebody kept to the old address may stop working.",
    contactButton: "Contact",
    contactName: (brand: string) => `Contact: ${brand}`,
    contactTitle: (brand: string) => `Who to write to about ${brand}`,
    contactDescription: "Only our team sees this, and nothing is sent.",
    person: "Contact person",
    email: "Contact email",
    where: (sold: string | null, market: string) =>
      `${sold ? `Sold in ${sold}` : "Where it is sold isn't known"} · Opens under ${market}, in N-Gen`,
    off: "Take off",
    offName: (brand: string) => `Take off: ${brand}`,
    offTitle: (brand: string, client: string) => `Take ${brand} off ${client}?`,
    offConsequence: (brand: string, client: string, n: number, picked: boolean) =>
      `${
        n === 0
          ? `N-Gen has no car of ${brand} open for ${client} now.`
          : picked
            ? `Its ${cars(n)} ${n === 1 ? "stays" : "stay"} open in N-Gen: chosen one by one, not through the brand.`
            : `N-Gen closes its ${cars(n)} for everybody at ${client}, within ten minutes.`
      } ${client}'s plan no longer counts for ${brand}. Nothing is deleted, and its website doesn't change.`,
    done: {
      added: "The brand was added.",
      market: "The market was changed.",
      contact: "The contact was saved.",
      off: "The brand was taken off.",
    },
  },
  people: {
    title: "People in N-Gen",
    none: "Nobody is invited yet.",
    columns: { person: "Person", role: "Role", last: "Last signed in", act: "Change" },
    never: "Never",
    invited: "Invited, not arrived",
    unnamed: "No name",
    roles: { owner: "Owner", creator: "Creator", viewer: "Viewer" },
    roleHelp: {
      owner: "Uses N-Gen, and invites and removes their own colleagues.",
      creator: "Makes pictures and films.",
      viewer: "Looks, and changes nothing.",
    },
    invite: "Invite a person",
    inviteTitle: (client: string) => `Invite a person to ${client}`,
    inviteDescription: "They get an email with a link to N-Gen.",
    full: (n: number) =>
      `${n === 1 ? "The plan's only seat is" : `All ${n} seats of the plan are`} taken. Remove somebody first.`,
    email: "Email address",
    role: "Role",
    next: "Continue",
    askTitle: "Send the invitation?",
    ask: (email: string, client: string, role: string) =>
      `${email} gets an email now, and can open ${client} in N-Gen as ${role}.`,
    send: "Send the email",
    roleButton: "Role",
    roleName: (who: string) => `Role: ${who}`,
    roleTitle: "Change their role",
    again: "Send again",
    againName: (who: string) => `Send again: ${who}`,
    againTitle: "Send the invitation again?",
    againConsequence: (who: string) => `${who} gets another email with a new link.`,
    remove: "Remove",
    removeName: (who: string) => `Remove: ${who}`,
    removeTitle: "Remove this person?",
    removeConsequence: (who: string, client: string) =>
      `${who} can't open ${client} in N-Gen any more. They get no email. You can invite them again.`,
    done: {
      invited: "The email was sent.",
      again: "The email was sent again.",
      role: "The role was changed.",
      removed: "Removed.",
    },
  },
} as const;

export const clientsFailure = {
  pageOff: "Changing clients is switched off. Nothing was changed.",
  notAllowed: "Your role can't change clients. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "Something in the form isn't right. Nothing was changed.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  signInAgain: "Your sign-in has expired. Nothing was changed. Sign in again.",
  unconfirmed:
    "We couldn't confirm whether this was done. Close this and look at the page before trying again.",
} as const;

/** The markets N-Gen has names for, as the brand's link keeps them. */
export const LINK_MARKETS = [
  { value: "eg", label: "Egypt" },
  { value: "uae", label: "UAE" },
  { value: "sa", label: "Saudi Arabia" },
] as const;
