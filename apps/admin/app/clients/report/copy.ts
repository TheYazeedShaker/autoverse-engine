// Our own side of the monthly report: its list, its checking and its sending. What the client reads is in words-en.ts.

const days = 30;

export const reportCopy = {
  title: "Monthly reports",
  open: "Monthly reports",
  back: "← Clients",
  loading: "Loading the reports…",
  loadingOne: "Working out this client's month…",
  months: "Month",
  earlier: (month: string) => `← ${month}`,
  later: (month: string) => `${month} →`,
  about:
    "Growth and Enterprise clients get one. The figures are ready on the 1st: check them, add a note and send by the 3rd. Nothing is sent by itself.",
  running: (month: string) => `${month} isn't over yet, so nothing can be sent.`,
  empty: "No client's plan has a monthly report.",
  toSend: (left: number, all: number) =>
    left === 0 ? `All ${all} are sent.` : `${left} of ${all} still to send.`,
  columns: {
    client: "Client",
    plan: "Plan",
    state: "Report",
    note: "Note",
    address: "Email address",
  },
  yes: "Yes",
  no: "Not yet",
  addressNo: "None: add one first",
  state: {
    running: "Month not over",
    draft: "To check and send",
    asked: "Not sent: started, then stopped",
    taken: "On its way",
    unknown: "Say whether it arrived",
    failed: "Didn't go: send it again",
    sent: (day: string) => `Sent ${day}`,
  },
  failures: {
    missing: "Monthly reports aren't here yet: the database doesn't have them.",
    refused: "Your role can't read clients.",
    not_found: "There is no such client.",
    failed: "The report couldn't be loaded.",
  },
  check: {
    title: "Check and send",
    draft: "Read the report below as the client will. Then add a short note and send it.",
    running: (month: string) => `${month} isn't over yet. This is how it looks so far.`,
    sent: (day: string, who: string | null) =>
      `Sent ${day}${who ? ` by ${who}` : ""}. The client keeps seeing it as it was sent.`,
    waiting: (state: string) => `${state}. It isn't settled whether the client has it.`,
    lastTo: (to: string, ends: string | null) =>
      `Last email: ${to}.${ends ? ` Its private link works until ${ends}.` : ""}`,
    noPlan: "This client's plan has no monthly report, so it can't be sent.",
    nothing: "Nothing was recorded for this client, so there is nothing to send.",
    noAddress:
      "It can't be sent: we have no email address for this client. Add who we write to about a brand, or the billing email, in Profile & Markets.",
    notYours: "Only the owner and operations can write the note and send it.",
    note: "Our note",
    noNote: "No note yet. The report leaves the part out when there is none.",
  },
  note: {
    write: "Write the note",
    change: "Change the note",
    title: "Our note on this month",
    description:
      "Two or three sentences the figures can't say: why it went up or down, and what we suggest. Leave it empty to send the report without one.",
    label: "Note",
    long: (max: number) => `At most ${max} characters.`,
    save: "Save the note",
    done: "The note is saved.",
  },
  email: {
    title: "The email",
    subject: "Subject",
    hello: (client: string) => `Hello ${client} team,`,
    intro: (month: string) => `Here is how ${month} went.`,
    button: (month: string) => `Open the ${month} report`,
    // Ours, not the email's: why its button is off here.
    off: "Off in this preview. Its private link is made when we send the report, and is only in the client's email. The report itself is below.",
    link: `This private link works for ${days} days. Anyone who has it can read the report, so share it only inside your company.`,
    reply: "Questions? Reply to this email and our team will answer.",
  },
  send: {
    button: "Send",
    again: "Send it again",
    title: (client: string, month: string) => `Send ${client} its ${month} report?`,
    note: `An email with a private link goes out at once. The link works for ${days} days. The report can't be changed after that.`,
    noteAgain: `The same report goes out again, with a new private link that works for ${days} days.`,
    withoutNote: "There is no note from us in it.",
    to: "Send it to",
    label: "Send it",
    done: (to: string) => `Sent to ${to}.`,
  },
  sending: {
    title: "The last email",
    asked: (to: string) =>
      `Sending to ${to} was started, but the email hasn't left. Say so here, then send it again.`,
    onItsWay: (to: string) => `It is on its way to ${to}. Look again in two minutes.`,
    unknown: (to: string) =>
      `Nobody can confirm that the email to ${to} arrived. Ask the client or look in the email service, then say so here. Nothing is sent again by itself.`,
    again: "Look again",
    arrived: "It arrived",
    arrivedTitle: "Did it arrive?",
    arrivedNote: "The report stays sent.",
    didNot: "It didn't arrive",
    didNotTitle: "It didn't arrive?",
    didNotNote: "Its link stops working, and the report can be sent again.",
    settledSent: "Kept as sent.",
    settledNot: "It can be sent again.",
  },
  preview: "The report",
};

export const reportFailure = {
  pageOff: "Monthly reports are switched off. Nothing was changed.",
  notAllowed: "Your role can't change this. Nothing was changed.",
  guardFailed: "Your access couldn't be checked. Nothing was changed. Try again.",
  invalid: "Something in it isn't right. Nothing was changed. Refresh the page and try again.",
  signInAgain: "You were signed out. Nothing was changed. Sign in and try again.",
  notReady: "This isn't switched on yet. Nothing was changed.",
  notConnected: "Sending isn't connected yet. Nothing was sent.",
  unconfirmed:
    "Nobody can confirm that this was saved. Close this and look at the page before you try again.",
  sendUnknown:
    "Nobody can confirm that the email left. Don't send it again: close this and look at the page.",
  notSent: "The email service refused it, so nothing was sent. Close this, then send it again.",
  noEmail: "Email isn't set up on the configurator server. Nothing was sent.",
  notStarted:
    "The configurator server didn't take it. Nothing was sent. Close this, then try again.",
  sentNotRecorded:
    "It was sent, but that couldn't be written down. Close this and say on the page that it arrived.",
  notSentNotRecorded:
    "It wasn't sent, and that couldn't be written down. Close this and say on the page that it didn't arrive.",
};
