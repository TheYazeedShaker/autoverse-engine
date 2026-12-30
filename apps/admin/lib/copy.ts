// Every sentence the sign-in and status screens show, in one place. Plain, short, one idea each.
// The same answer whatever the email is (known or not): nothing here says whether an account exists.

export const statusCopy = {
  signedOut: {
    title: "Signed out",
    sentence: "You're signed out of the admin.",
    action: "Sign in",
    href: "/sign-in",
  },
  inactive: {
    title: "Signed out",
    sentence: "Your admin access is switched off, so you've been signed out.",
    action: "Back to sign in",
    href: "/sign-in",
  },
  notStaff: {
    title: "Signed out",
    sentence: "This account doesn't have admin access, so you've been signed out.",
    action: "Back to sign in",
    href: "/sign-in",
  },
  noAccess: {
    title: "No access",
    sentence: "You don't have access to this.",
    action: "Go to the admin home",
    href: "/",
  },
  linkExpired: {
    title: "This link didn't work",
    // A link opens only in the browser that asked for it. This page is in the one the email opened, so a link
    // asked for from here works.
    sentence:
      "It expired, was used already or opened in a different browser than the one that asked for it, so ask for a new one here.",
    action: "Send a new link here",
    href: "/sign-in/link",
  },
  tooManyAttempts: {
    title: "Too many attempts",
    sentence: "There have been too many attempts, so wait a few minutes before trying again.",
    action: "Back to sign in",
    href: "/sign-in",
  },
  wentWrong: {
    title: "Something went wrong",
    sentence: "Something went wrong on our side.",
    action: "Try again",
    href: "/",
  },
  notFound: {
    title: "Not found",
    sentence: "There's no admin page at this address.",
    action: "Go to the admin home",
    href: "/",
  },
} as const;

export type StatusKey = keyof typeof statusCopy;

/** Shown under a form that only works with JavaScript, when it is off. */
export const needsScript = "Turn on JavaScript in this browser to continue.";

export const signInCopy = {
  panelTitle: "Nmesis admin",
  panelLine: "Operations for every brand on the Engine.",
  title: "Sign in",
  subtitle: "Use your staff account.",
  email: "Email",
  password: "Password",
  submit: "Sign in",
  forgot: "Forgot password?",
  emailLink: "Email me a sign-in link",
  google: "Continue with Google",
  or: "or",
  wrongPassword: "That email and password don't match.",
  fillBoth: "Enter your email and password.",
  unavailable: "Sign-in isn't available right now. Try again in a moment.",
  footer: "Access is managed by a Nmesis owner.",
} as const;

export const linkCopy = {
  title: "Email me a link",
  subtitle: "We'll send a one-time sign-in link to your staff email.",
  email: "Email",
  submit: "Send the link",
  sent: "If that email belongs to a staff account, a sign-in link is on its way.",
  sentNote:
    "It works only in this browser. If your phone opens links in another one, ask for the link from there.",
  back: "Back to sign in",
  fillEmail: "Enter your email.",
} as const;

/** Where an invite lands (/welcome). */
export const welcomeCopy = {
  title: "Your admin account is ready",
  subtitle: "Three short steps and you're in. Use the email your invite came to.",
  steps: [
    "Ask for a sign-in link, and open it in the same browser.",
    "Set up two-step sign-in with an authenticator app.",
    "Choose a password.",
  ],
  action: "Email me a sign-in link",
  help: "If no email comes in a few minutes, ask the owner who invited you to send the invite again.",
} as const;

export const forgotCopy = {
  title: "Forgot password",
  subtitle: "We'll email you a link to set a new password.",
  email: "Email",
  submit: "Send the link",
  sent: "If that email belongs to a staff account, a link to set a new password is on its way.",
  sentNote: linkCopy.sentNote,
  back: "Back to sign in",
  fillEmail: "Enter your email.",
} as const;

export const totpCopy = {
  title: "Two-step sign-in",
  subtitle: "Enter the six-digit code from your authenticator app.",
  code: "Six-digit code",
  submit: "Continue",
  wrongCode: "That code didn't work. Use the newest code from your app.",
  fillCode: "Enter the six digits from your app.",
  enrolTitle: "Set up two-step sign-in",
  enrolSubtitle: "Every staff account signs in with a code from an authenticator app.",
  enrolStart: "Set up my authenticator app",
  enrolScan: "Scan this code with your authenticator app, then enter the six digits it shows.",
  enrolSecret: "Or enter this key by hand:",
  qrAlt: "A QR code for your authenticator app",
  signOut: "Sign out",
} as const;

/** The admin asks for at least this many characters; Auth may ask for more. */
export const MIN_PASSWORD_LENGTH = 12;
/** Supabase Auth refuses longer passwords. */
export const MAX_PASSWORD_LENGTH = 72;

export const setPasswordCopy = {
  title: "Set your password",
  subtitle: "Use at least twelve characters.",
  password: "New password",
  confirm: "New password again",
  submit: "Save the password",
  mismatch: "The two passwords don't match.",
  tooShort: "Use at least twelve characters.",
  tooLong: "Use at most 72 characters.",
  weak: "Choose a stronger password.",
  same: "Choose a password you don't use here already.",
  failed: "The password wasn't saved. Try again.",
  saved: "Your password is saved.",
  backHome: "Back to the admin home",
} as const;

/** The shell (A3b): the sidebar, the top bar and each area's one-line empty state. */
export const shellCopy = {
  product: "Nmesis",
  productLine: "Admin portal",
  skipToContent: "Skip to content",
  nav: "Admin areas",
  openMenu: "Menu",
  closeMenu: "Close the menu",
  collapse: "Collapse",
  expand: "Expand",
  /** Another page is on its way; its name. */
  loading: (page: string) => `Loading ${page}…`,
  /** This page is being read again. */
  busy: "Loading…",
  navIncomplete: "Some areas couldn't be loaded. Reload the page to try again.",
  market: "Market",
  allMarkets: "All markets",
  marketsUnavailable: "Markets can't be loaded right now.",
  companyWide: "This page covers the whole company, so it shows every market.",
  /** The help button beside "All markets" where there is no switcher. */
  marketHelp: "About the market",
  marketNotSaved: "Market not saved. Try again.",
  /** The theme toggle names the theme it switches to. */
  toDark: "Dark",
  toLight: "Light",
  themeSuffix: " theme",
  environment: { production: "Production", preview: "Preview", local: "Local" },
  /** The same on a phone, where the bar is full. */
  environmentShort: { production: "Prod", preview: "Prev", local: "Local" },
  search: {
    open: "Search",
    title: "Find a page, brand or car",
    results: "Places",
    close: "Close",
    page: "Page",
    brand: (cars: number) => `Brand, ${cars} ${cars === 1 ? "car" : "cars"}`,
    car: "Car",
    loading: "Loading brands and cars…",
    none: "Nothing has that name.",
    failed:
      "Brands and cars couldn't be loaded, so only pages can be found. Open it again to retry.",
  },
  bell: {
    title: "Alerts",
    button: (count: string | null) => (count ? `Alerts, ${count} not read` : "Alerts"),
    close: "Close the alerts",
    empty: "No alerts.",
    failed: "Alerts couldn't be loaded. Reload the page to try again.",
    all: "All alerts",
    markRead: "Mark as read in the current admin ↗",
    newTab: ", opens in a new tab",
    /** With each role's notifications, behind admin_role_notifications. */
    notifications: {
      title: "Notifications",
      button: (count: string | null) =>
        count ? `Notifications, ${count} not read` : "Notifications",
      close: "Close the notifications",
      mine: "For you",
      alerts: "System alerts",
      none: "Nothing new for you.",
      failed: "Your notifications couldn't be loaded. Reload the page to try again.",
      markAll: "Mark all as read",
      marking: "Marking…",
      notRead: "Not read",
      urgent: "Urgent",
      leadNew: (car: string) => `New lead: ${car}`,
      leadWaiting: (car: string) => `Waiting more than a day for a call: ${car}`,
      noCar: "no car named",
      invoiceLate: (number: string) => `Invoice ${number} is late`,
      due: (day: string) => `due ${day}`,
      tokensLow: (client: string) => `${client} is running low on tokens`,
      tokensOut: (client: string) => `${client} has no tokens left`,
      left: (n: string) => `${n} left`,
      leftUntil: (n: string, day: string) => `${n} left until ${day}`,
      moreAfter: (day: string) => `new ones come after ${day}`,
      notRenewed: "a trial's tokens don't renew",
      brochureComplete: (car: string) => `${car}'s brochure looks complete: check it`,
      brochureChanged: (car: string) => `${car}'s brochure changed since it went live: check it`,
    },
    failure: {
      pageOff: "Notifications are switched off.",
      notAllowed: "Your role can't do this.",
      guardFailed: "Your access couldn't be checked. Try again.",
      invalid: "That request isn't valid.",
      notReady: "Marking as read isn't switched on yet.",
      signInAgain: "Your sign-in has expired. Sign in again.",
      notSaved: "That wasn't marked as read. Try again.",
    },
  },
  accountMenu: "Your account",
  setPassword: "Set a password",
  signOut: "Sign out",
  arrivesIn: (label: string, step: string) => `${label} arrives in ${step}.`,
} as const;
