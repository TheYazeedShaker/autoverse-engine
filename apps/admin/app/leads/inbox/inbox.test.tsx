// @vitest-environment jsdom
// The export and one lead's page with made-up people: what each kind of reader is offered, that a full
// phone appears only as the answer to a reveal, and that nothing claims to be saved when it wasn't.
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { detailCopy, failureCopy, inboxCopy } from "./copy";
import { ExportButton } from "./export-button";
import { DETAIL } from "./fixtures";
import { LeadDetail } from "./lead-detail";
import type { ExportResult, LeadActions, Reveal } from "./types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const FULL_PHONE = "+999 100 200 321";
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole("button", { name })));

const exporting = (onExport: () => Promise<ExportResult>) =>
  render(<ExportButton people={31} leads={32} older={0} why={null} onExport={onExport} />);

describe("ExportButton", () => {
  it("says why it can't be pressed", () => {
    render(
      <ExportButton people={0} leads={0} older={0} why="Only older ones." onExport={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: inboxCopy.export.open })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Only older ones.");
  });

  it("says how many people the export holds before making it", async () => {
    const onExport = vi.fn(async () => ({
      ok: true as const,
      csv: "x",
      people: 31,
      leads: 32,
      fileName: "leads.csv",
      missing: null,
    }));
    URL.createObjectURL = vi.fn(() => "blob:fixture");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    exporting(onExport);
    await press(inboxCopy.export.open);
    expect(screen.getByText(inboxCopy.export.ask(31, 32, 0))).toBeInTheDocument();
    expect(onExport).not.toHaveBeenCalled();
    await press("Export 32 leads");
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture");
    expect(screen.getByRole("status")).toHaveTextContent(inboxCopy.export.done(31));
  });

  it("says which of them recorded no consent, and how many people at most", () => {
    const { ask } = inboxCopy.export;
    expect(ask(31, 32, 0)).not.toMatch(/consent|up to/);
    expect(ask(5, 6, 2)).toMatch(
      /details of up to 5 people, in 6 leads\. 2 of them came from the older/,
    );
    expect(ask(3, 3, 3)).toMatch(
      /All of them came from the older form, which kept no record of consent/,
    );
    expect(ask(1, 1, 1)).toMatch(/details of 1 person, in 1 lead\. It came from/);
  });

  it("says nothing was exported when it wasn't", async () => {
    exporting(async () => ({ ok: false, reason: "Your role can't export leads." }));
    await press(inboxCopy.export.open);
    await press("Export 32 leads");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Nothing was exported. Your role can't export leads.",
    );
  });
});

const actions = (over: Partial<LeadActions> = {}): LeadActions => ({
  setStatus: vi.fn(async () => ({ ok: true as const })),
  addNote: vi.fn(async () => ({ ok: true as const })),
  ...over,
});
const detail = (given?: LeadActions, reveal?: Reveal) =>
  render(<LeadDetail lead={DETAIL} backHref="/leads" reveal={reveal} actions={given} />);

describe("LeadDetail", () => {
  it("is read-only and masked without a reveal or actions", () => {
    detail();
    expect(screen.getByText("+*******21")).toBeInTheDocument();
    expect(screen.getByText("f***@***.test")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("reveals one value per press, and forgets it when hidden", async () => {
    const reveal = vi.fn<Reveal>(async () => ({ ok: true, value: FULL_PHONE }));
    const { container } = detail(undefined, reveal);
    // Showing a phone isn't working the lead: no note and no status with it.
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(reveal).not.toHaveBeenCalled();
    expect(container.innerHTML).not.toContain(FULL_PHONE);
    await press(detailCopy.revealLabel("phone"));
    expect(reveal.mock.calls).toEqual([[DETAIL.id, "phone"]]);
    expect(screen.getByText(FULL_PHONE)).toBeInTheDocument();
    expect(screen.getByText("f***@***.test")).toBeInTheDocument();
    await press(detailCopy.hideLabel("phone"));
    expect(container.innerHTML).not.toContain(FULL_PHONE);
    await press(detailCopy.revealLabel("phone"));
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it("keeps the mask when a reveal is refused or fails", async () => {
    detail(undefined, async () => ({ ok: false, reason: "Your role can't see it." }));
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
