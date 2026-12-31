import { z } from "zod";
import { LENGTHS } from "./story";

// What may be asked about a client's monthly report: each is an admin-mutate action with its own input. It and the
// database check it again. A sending goes with what the person looked at: the figures, and the email's own words.

const of = {
  organisation_id: z.guid(),
  month: z.iso.date(),
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
};

export const ReportRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save_client_report"),
    input: z.strictObject({
      ...of,
      note: z.string().trim().max(LENGTHS.note).nullable(),
      lang: z.literal("en"),
    }),
  }),
  z.strictObject({
    action: z.literal("settle_report_send"),
    input: z.strictObject({ send_id: z.guid(), arrived: z.boolean() }),
  }),
]);
export type ReportRequest = z.output<typeof ReportRequest>;

export const SendReport = z.strictObject({
  ...of,
  send_to: z.string().trim().min(3).max(320),
  subject: z.string().trim().min(1).max(LENGTHS.subject),
  lines: z.array(z.string().trim().min(1).max(LENGTHS.line)).min(1).max(LENGTHS.lines),
  figures_mark: z.string().regex(/^[0-9a-f]{32}$/),
});
export type SendReport = z.output<typeof SendReport>;
