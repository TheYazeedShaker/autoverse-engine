// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffActionResult, StaffUser } from "./contract";
import { actionCopy, changeRoleCopy, failureCopy, inviteCopy, usersCopy } from "./copy";
import { roleAreas, SEEDED } from "./role-access-data";
import { UsersPanel } from "./users-panel";

const run = vi.hoisted(() => vi.fn<(input: unknown) => Promise<StaffActionResult>>());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ runStaffAction: run }));
vi.mock("../profile/actions", () => ({ setStaffName: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), unstable_rethrow: () => {} }));

const user = (over: Partial<StaffUser>): StaffUser => ({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Fixture Owner",
  saved: "Fixture Owner",
  role: "superadmin",
  active: true,
  you: false,
  shortId: null,
  account: null,
  ...over,
});
const ME = user({ you: true });
const SALES = user({
  id: "00000000-0000-4000-8000-000000000003",
  name: "Fixture Sales",
  role: "sales",
});
const OFF = user({
  id: "00000000-0000-4000-8000-000000000101",
  name: "Fixture Off",
  role: "ops",
  active: false,
});
const NAMELESS = user({
  id: "00000000-0000-4000-8000-000000000106",
  name: null,
  role: "hr",
  shortId: "00000106",
});
const USERS = [ME, SALES, NAMELESS, OFF];

beforeEach(() => {
  run.mockReset();
  refresh.mockReset();
});
afterEach(cleanup);

const show = (props: Partial<Parameters<typeof UsersPanel>[0]> = {}) =>
  render(
    <UsersPanel
      users={USERS}
      accounts="missing"
      areas={roleAreas(SEEDED)}
      canManage
      ready
      {...props}
    />,
  );
/** The list renders twice (table and cards); jsdom applies no CSS, so tests look at the table. */
const table = () => within(screen.getByRole("table", { name: "Users" }));
const menuButton = (name: string) => table().getByRole("button", { name: `Actions for ${name}` });
const openMenu = (name: string) => fireEvent.keyDown(menuButton(name), { key: "Enter" });
const choose = (name: string, item: string) => {
  openMenu(name);
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
};
const status = () =>
  screen
    .getAllByRole("status")
    .map((s) => s.textContent)
    .join("");

describe("the list", () => {
  it("shows role and status, counts who is on, and marks you", () => {
    show();
    expect(screen.getByText("3 active · 1 switched off")).toBeTruthy();
    const row = table().getByRole("rowheader", { name: /Fixture Owner/ });
    expect(row.textContent).toContain("you");
    expect(table().getByText("Switched off")).toBeTruthy();
    expect(table().getByText("ID 00000106")).toBeTruthy();
  });

  it("leaves out what there is no data for (scope, sign-offs, last active, invite status)", () => {
    show();
    expect(
      table()
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["User", "Role", "Status", "Actions"]);
    expect(screen.getByText(usersCopy.roleChangeMissing)).toBeTruthy();
  });

  it("offers nothing on yourself", () => {
    show();
    expect(table().queryByRole("button", { name: /Actions for Fixture Owner/ })).toBeNull();
    expect(table().getAllByRole("button")).toHaveLength(3);
  });

  it("read only for someone who isn't an owner", () => {
    show({ canManage: false, ready: false });
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByText(usersCopy.ownerOnly)).toBeTruthy();
  });

  it("staff-admin not there: the list stays, the actions go, and it says why", () => {
    show({ ready: false });
    expect(table().getAllByRole("rowheader")).toHaveLength(4);
    expect(table().queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("button", { name: "Invite user" })).toHaveProperty("disabled", true);
    expect(screen.getByText(usersCopy.notReady)).toBeTruthy();
  });

  it("someone on can be sent an invite, reset or switched off; someone off only switched on", () => {
    show();
    openMenu("Fixture Sales");
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual([
      "Resend invite",
      "Reset two-step sign-in",
      "Switch off",
    ]);
    cleanup();
    show();
    openMenu("Fixture Off");
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Switch on"]);
  });
});

describe("with the sign-in accounts", () => {
  const account = (email: string, pending = false) => ({
    email,
    pending,
    lastActive: pending ? null : "3h ago",
  });
  const KNOWN = [
    { ...ME, account: account("owner@example.test") },
    { ...SALES, account: account("sales@example.test") },
    { ...NAMELESS, account: account("nameless@example.test", true) },
    { ...OFF, account: account("off@example.test") },
  ];
  const showKnown = () => show({ users: KNOWN, accounts: "ok" });
  const items = () => screen.getAllByRole("menuitem").map((i) => i.textContent);

  it("shows emails, last active and the pending invite, and counts it", () => {
    showKnown();
    expect(screen.getByText("2 active · 1 invite pending · 1 switched off")).toBeTruthy();
    expect(table().getByRole("columnheader", { name: "Last active" })).toBeTruthy();
    expect(table().getByText("sales@example.test")).toBeTruthy();
    expect(table().getAllByText("3h ago")).toHaveLength(3);
    expect(table().getByText("invite pending")).toBeTruthy();
    expect(screen.queryByText(usersCopy.roleChangeMissing)).toBeNull();
  });

  it("offers an invite again only to someone pending, and a reset only to someone who signed in", () => {
    showKnown();
    openMenu("Fixture Sales");
    expect(items()).toEqual(["Change role", "Reset two-step sign-in", "Switch off"]);
    cleanup();
    showKnown();
    openMenu("Name not set (nameless@example.test)");
    expect(items()).toEqual(["Change role", "Resend invite", "Switch off"]);
    cleanup();
    showKnown();
    openMenu("Fixture Off");
    expect(items()).toEqual(["Change role", "Switch on"]);
  });

  it("they couldn't be read: the list and the role change stay, and it says so", () => {
    show({ accounts: "failed" });
    expect(screen.getByText(usersCopy.accountsFailed)).toBeTruthy();
    openMenu("Fixture Sales");
    expect(items()).toContain("Change role");
  });

  it("changes a role: not the one they have, says what the new one can do, then does it", async () => {
    run.mockResolvedValue({ kind: "done" });
    showKnown();
    choose("Fixture Sales", "Change role");
    const dialog = within(screen.getByRole("dialog", { name: "Change the role of Fixture Sales" }));
    expect(dialog.getByText(changeRoleCopy.description("Sales"))).toBeTruthy();
    expect(dialog.queryByRole("option", { name: "Sales" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Change role" }));
    expect(dialog.getByText(inviteCopy.roleRequired)).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText("New role"), { target: { value: "superadmin" } });
    expect(dialog.getByText(inviteCopy.ownerWarning)).toBeTruthy();
    fireEvent.change(dialog.getByLabelText("New role"), { target: { value: "hr" } });
    expect(dialog.getByText("Change: Staff")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Change role" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(run.mock.calls).toEqual([
      [{ action: "change_role", input: { user_id: SALES.id, role: "hr" } }],
    ]);
    expect(status()).toContain("Fixture Sales is HR now.");
  });
});

describe("a change asks first", () => {
  it("names the person and the consequence, and does nothing on Cancel", () => {
    show();
    choose("Fixture Sales", "Switch off");
    const dialog = screen.getByRole("alertdialog", { name: "Switch off Fixture Sales?" });
    expect(dialog.textContent).toContain(actionCopy.switch_off.consequence);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it("says who, by id, when there is no name", () => {
    show();
    choose("Name not set (ID 00000106)", "Switch off");
    expect(
      screen.getByRole("alertdialog", { name: "Switch off Name not set (ID 00000106)?" }),
    ).toBeTruthy();
  });

  it("done: closes and says so", async () => {
    run.mockResolvedValue({ kind: "done" });
    show();
    choose("Fixture Sales", "Reset two-step sign-in");
    fireEvent.click(screen.getByRole("button", { name: "Reset two-step sign-in" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(run.mock.calls.length).toBe(1);
    expect(run).toHaveBeenCalledWith({
      action: "reset_totp",
      input: { user_id: SALES.id },
    });
    expect(status()).toContain("Two-step sign-in reset for Fixture Sales.");
  });

  it("refused: stays open with the reason, and claims nothing", async () => {
    run.mockResolvedValue({ kind: "refused", message: "This is the last active owner." });
    show();
    choose("Fixture Sales", "Switch off");
    fireEvent.click(screen.getByRole("button", { name: "Switch off" }));
    await screen.findByText("This is the last active owner.");
    expect(screen.getByRole("button", { name: "Switch off" })).toBeTruthy();
    expect(screen.queryByText("Fixture Sales is switched off.")).toBeNull();
  });

  it.each([
    [
      "an unconfirmed answer",
      () => run.mockResolvedValue({ kind: "unconfirmed", message: failureCopy.unconfirmed }),
    ],
    ["a lost answer", () => run.mockRejectedValue(new Error("network"))],
  ])("%s: says so and offers no second try", async (_name, arrange) => {
    arrange();
    show();
    choose("Fixture Sales", "Switch off");
    fireEvent.click(screen.getByRole("button", { name: "Switch off" }));
    await screen.findByText(failureCopy.unconfirmed);
    expect(screen.queryByRole("button", { name: "Switch off" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});

describe("the invite", () => {
  const open = () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Invite user" }));
    return within(screen.getByRole("dialog", { name: "Invite user" }));
  };
  const type = (dialog: ReturnType<typeof open>, label: string, value: string) =>
    fireEvent.change(dialog.getByLabelText(label), { target: { value } });

  it("checks each field before anything is sent, and goes to the first that is wrong", () => {
    const dialog = open();
    type(dialog, "Work email", "not-an-email");
    fireEvent.click(dialog.getByRole("button", { name: "Send invite" }));
    for (const message of [
      inviteCopy.nameRequired,
      inviteCopy.emailInvalid,
      inviteCopy.roleRequired,
    ])
      expect(dialog.getByText(message)).toBeTruthy();
    expect(document.activeElement).toBe(dialog.getByLabelText("Name"));
    expect(run).not.toHaveBeenCalled();
  });

  it("says what the role can do, and warns about an owner", () => {
    const dialog = open();
    type(dialog, "Role", "hr");
    expect(dialog.getByText("Change: Staff")).toBeTruthy();
    expect(dialog.getByText("View: Overview, Changes")).toBeTruthy();
    type(dialog, "Role", "superadmin");
    expect(dialog.getByText(inviteCopy.ownerWarning)).toBeTruthy();
  });

  it("sends the cleaned values once, then says it was sent without the email", async () => {
    run.mockResolvedValue({ kind: "done" });
    const dialog = open();
    type(dialog, "Name", "  New Person ");
    type(dialog, "Work email", "New.Person@Example.test");
    type(dialog, "Role", "sales");
    fireEvent.click(dialog.getByRole("button", { name: "Send invite" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(run.mock.calls.length).toBe(1);
    expect(run).toHaveBeenCalledWith({
      action: "invite",
      input: { email: "new.person@example.test", role: "sales", display_name: "New Person" },
    });
    expect(status()).toBe("Invite sent.");
  });
});
