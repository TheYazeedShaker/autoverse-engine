// @vitest-environment jsdom
// The inbox and one lead's page with made-up people: what each kind of reader is offered, that a full
// phone appears only as the answer to a reveal, and that nothing claims to be saved when it wasn't.
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detailCopy, failureCopy, inboxCopy } from "./copy";
import { DETAIL, KPIS, LEADS, NOW } from "./fixtures";
import { LeadDetail } from "./lead-detail";
import { LeadInbox } from "./lead-inbox";
import type { LeadActions } from "./types";

vi.mock("next/form", () => ({
  default: ({ action, ...props }: { action: string }) => <form action={action} {...props} />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FULL_PHONE = "+999 100 200 321";
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

const inbox = (props: Partial<Parameters<typeof LeadInbox>[0]> = {}) =>
  render(
    <LeadInbox
      leads={LEADS}
      total={32}
      people={31}
      offset={0}
      page={1}
      kpis={KPIS}
      filters={{ type: null, status: null, from: null, to: null }}
      badDates={false}
      oneMarket={false}
      now={NOW}
      {...props}
    />,
  );

describe("LeadInbox", () => {
  it("lists each lead masked, linked by its id, with the design's words", () => {
    inbox();
    const row = within(screen.getByRole("table")).getAllByRole("row")[1]!;
    expect(within(row).getByRole("link", { name: "Fixture Person One" })).toHaveAttribute(
      "href",
      `/leads?tab=inbox&lead=${LEADS[0]!.id}`,
    );
    expect(row).toHaveTextContent("+*******21 · Fixture City");
    expect(row).toHaveTextContent("Test drive");
    expect(row).toHaveTextContent("6 h");
  });

  it("shows the figures, and no trend when there is nothing to compare with", () => {
    inbox();
    expect(screen.getByText("9 test drives · 3 quotes · 2 waitlist")).toBeInTheDocument();
    expect(screen.getByText("+18% vs the 7 days before")).toBeInTheDocument();
    cleanup();
    inbox({ kpis: { ...KPIS, newToday: 0, newTodayByType: [], testDrivesBefore: 0 } });
    expect(screen.getByText(inboxCopy.kpi.noneToday)).toBeInTheDocument();
    expect(screen.getByText(inboxCopy.kpi.noneBefore)).toBeInTheDocument();
  });

  it("shows nothing about what has no data yet", () => {
    const { container } = inbox();
    expect(container.textContent).not.toMatch(/assigned|SLA|dealer|routing/i);
  });

  it("says why the list is empty", () => {
    const none = { leads: [], total: 0, people: 0 };
    const quotes = { type: "quote", status: null, from: null, to: null } as const;
    for (const [props, line] of [
      [{}, inboxCopy.empty],
      [{ oneMarket: true }, inboxCopy.noneInMarket],
      [{ oneMarket: true, filters: quotes }, inboxCopy.noMatches],
      [{ offset: 50 }, inboxCopy.pastEnd],
    ] as const) {
      inbox({ ...none, ...props });
      expect(screen.getByText(line)).toBeInTheDocument();
      cleanup();
    }
  });

  it("has no export for someone who may only read", () => {
    inbox();
    expect(screen.queryByRole("button", { name: inboxCopy.export.open })).toBeNull();
  });

  it("says how many people the export holds before making it", async () => {
    const onExport = vi.fn(async () => ({
      ok: true as const,
      csv: "x",
      people: 31,
      leads: 32,
      fileName: "leads.csv",
    }));
    URL.createObjectURL = vi.fn(() => "blob:fixture");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    inbox({ onExport });
    await press(inboxCopy.export.open);
    expect(screen.getByText(inboxCopy.export.ask(31, 32))).toBeInTheDocument();
    expect(onExport).not.toHaveBeenCalled();
    await press("Export 31 people");
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture");
    expect(screen.getByRole("status")).toHaveTextContent(inboxCopy.export.done(31));
  });

  it("says nothing was exported when it wasn't", async () => {
    inbox({ onExport: async () => ({ ok: false, reason: "Your role can't export leads." }) });
    await press(inboxCopy.export.open);
    await press("Export 31 people");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nothing was exported. Your role can't export leads.",
    );
  });
});

const actions = (over: Partial<LeadActions> = {}): LeadActions => ({
  reveal: vi.fn(async () => ({ ok: true as const, value: FULL_PHONE })),
  setStatus: vi.fn(async () => ({ ok: true as const })),
  addNote: vi.fn(async () => ({ ok: true as const })),
  ...over,
});
const detail = (given?: LeadActions) =>
  render(<LeadDetail lead={DETAIL} backHref="/leads" actions={given} />);

describe("LeadDetail", () => {
  it("is read-only and masked without actions", () => {
    detail();
    expect(screen.getByText("+*******21")).toBeInTheDocument();
    expect(screen.getByText("f***@***.test")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("reveals one value per press, and forgets it when hidden", async () => {
    const given = actions();
    const { container } = detail(given);
    expect(given.reveal).not.toHaveBeenCalled();
    expect(container.innerHTML).not.toContain(FULL_PHONE);
    await press(detailCopy.revealLabel("phone"));
    expect(vi.mocked(given.reveal).mock.calls).toEqual([[DETAIL.id, "phone"]]);
    expect(screen.getByText(FULL_PHONE)).toBeInTheDocument();
    expect(screen.getByText("f***@***.test")).toBeInTheDocument();
    await press(detailCopy.hideLabel("phone"));
    expect(container.innerHTML).not.toContain(FULL_PHONE);
    await press(detailCopy.revealLabel("phone"));
    expect(given.reveal).toHaveBeenCalledTimes(2);
  });

  it("keeps the mask when a reveal is refused or fails", async () => {
    detail(actions({ reveal: async () => ({ ok: false, reason: "Your role can't see it." }) }));
    await press(detailCopy.revealLabel("phone"));
    expect(screen.getByRole("alert")).toHaveTextContent("Not shown. Your role can't see it.");
    expect(screen.getByText("+*******21")).toBeInTheDocument();
  });

  it("saves a note once, and clears the box only then", async () => {
    const given = actions();
    detail(given);
    await press(detailCopy.saveNote);
    expect(given.addNote).not.toHaveBeenCalled();
    expect(screen.getByText(detailCopy.noteEmpty)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Called back. " } });
    await press(detailCopy.saveNote);
    expect(vi.mocked(given.addNote).mock.calls).toEqual([[DETAIL.id, "Called back."]]);
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.getByText(detailCopy.noteSaved)).toBeInTheDocument();
  });

  it("keeps the note and says so when it wasn't saved", async () => {
    detail(actions({ addNote: async () => ({ ok: false, reason: "Saving isn't set up yet." }) }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Called back." } });
    await press(detailCopy.saveNote);
    expect(screen.getByText("Note not saved. Saving isn't set up yet.")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Called back.");
  });

  it("marks a new lead contacted, or sets any other status", async () => {
    const given = actions();
    detail(given);
    await press(detailCopy.markContacted);
    expect(given.setStatus).toHaveBeenLastCalledWith(DETAIL.id, "contacted");
    expect(screen.getByText("Marked contacted.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "closed" } });
    await press(detailCopy.saveStatus);
    expect(given.setStatus).toHaveBeenLastCalledWith(DETAIL.id, "closed");
  });

  it("doesn't call it unsaved when it may have been saved", async () => {
    detail(
      actions({
        addNote: async () => ({ ok: false, reason: failureCopy.unconfirmed, unconfirmed: true }),
      }),
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Called back." } });
    await press(detailCopy.saveNote);
    expect(screen.getByText(failureCopy.unconfirmed)).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Called back.");
  });

  it("doesn't guess when a save never answers", async () => {
    detail(
      actions({
        setStatus: async () => {
          throw new Error("network");
        },
      }),
    );
    await press(detailCopy.markContacted);
    expect(screen.getByText(failureCopy.unconfirmed)).toBeInTheDocument();
  });
});
