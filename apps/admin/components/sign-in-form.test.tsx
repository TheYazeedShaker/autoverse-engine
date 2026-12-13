// @vitest-environment jsdom
// The sign-in screen's Google button: shown only when the server's ADMIN_GOOGLE_SIGNIN is "on". Off,
// the button and its "or" go, and "Email me a sign-in link" stays where it was, under the form.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SignInPage from "../app/sign-in/page";
import { signInCopy } from "../lib/copy";
import { SignInForm } from "./sign-in-form";

// The page reads its Supabase settings through a server-only module.
vi.mock("server-only", () => ({}));

const config = { url: "http://127.0.0.1:54399", anonKey: "sb_publishable_fixture" };

afterEach(cleanup);

function expectGoogle(shown: boolean) {
  const google = screen.queryByRole("button", { name: signInCopy.google });
  const or = screen.queryByText(signInCopy.or, { exact: true });
  if (shown) {
    expect(google).not.toBeNull();
    expect(or).not.toBeNull();
  } else {
    expect(google).toBeNull();
    expect(or).toBeNull();
  }
  // The emailed link is offered either way, after the password form.
  const link = screen.getByRole("link", { name: signInCopy.emailLink });
  const submit = screen.getByRole("button", { name: signInCopy.submit });
  expect(submit.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  if (google) {
    expect(google.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
}

describe("SignInForm", () => {
  it("off: no Google button and no 'or'", () => {
    render(<SignInForm config={config} next="/" google={false} />);
    expectGoogle(false);
  });

  it("on: the Google button, after its 'or'", () => {
    render(<SignInForm config={config} next="/" google />);
    expectGoogle(true);
  });
});

describe("the sign-in page reads ADMIN_GOOGLE_SIGNIN on the server", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.SUPABASE_URL = config.url;
    process.env.SUPABASE_ANON_KEY = config.anonKey;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  async function renderPage() {
    render(await SignInPage({ searchParams: Promise.resolve({}) }));
  }

  it("unset: hidden", async () => {
    delete process.env.ADMIN_GOOGLE_SIGNIN;
    await renderPage();
    expectGoogle(false);
  });

  it("off: hidden", async () => {
    process.env.ADMIN_GOOGLE_SIGNIN = "off";
    await renderPage();
    expectGoogle(false);
  });

  it("on: shown", async () => {
    process.env.ADMIN_GOOGLE_SIGNIN = "on";
    await renderPage();
    expectGoogle(true);
  });
});
