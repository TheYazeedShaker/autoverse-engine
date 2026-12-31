import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { reportsOn } from "../clients/report/read";
import { Report } from "../clients/report/report";
import { readByLink } from "./read";

export const metadata: Metadata = { title: { absolute: "Monthly report · Nmesis" } };

const copy = {
  closed: {
    title: "This link doesn't open a report",
    text: "A private link works for 30 days, and only as a whole. Reply to the email it came in and we'll send you a new one.",
  },
  failed: {
    title: "The report couldn't be loaded",
    text: "Nothing is wrong with your link. Try again in a minute.",
  },
};

// A client's monthly report by its private link, for whoever has it: no sign-in, nothing of the admin around it, and
// nothing said about why a link doesn't open. next.config.mjs keeps it out of every cache and its address out of every
// Referer; the layout keeps it out of search. Off by its flag, there is no such page.
export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await reportsOn())) notFound();
  const read = await readByLink((await searchParams).key);
  return (
    <main className="report-sheet min-h-screen">
      <div className="mx-auto max-w-4xl">
        {read.kind === "ok" ? (
          <Report
            alone
            client={read.report.client.name}
            month={read.report.month}
            note={read.report.note}
            figures={read.report.figures}
            preparedAt={read.report.sent_at}
          />
        ) : (
          <div className="flex flex-col gap-2 px-4 py-16">
            <h1 className="text-2xl font-semibold text-balance">{copy[read.kind].title}</h1>
            <p className="text-admin-ink-muted max-w-prose">{copy[read.kind].text}</p>
          </div>
        )}
      </div>
    </main>
  );
}
