import { Suspense } from "react";
import { z } from "zod";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readCommercial } from "../../lib/commercial/read";
import { dateIn } from "../../lib/overview/figures";
import { Bar } from "../analytics/parts";
import { awsWords, type AwsBudget } from "./aws-words";
import { financeCopy } from "./copy";

// Amazon's cost against its budget, at the top of "What it costs to run" (public.admin_finance_aws_budget).
// The figures are the last ones the current admin asked Amazon for: this never asks, and says how old they are.

const c = financeCopy.aws;
const amount = z.number().nullable();
const word = z.string().nullable();
const Budget = z
  .object({
    at: z.string().refine((at) => !Number.isNaN(Date.parse(at))),
    budget: z.object({ currency: word, amount, spent: amount, forecast: amount }).nullable(),
    month: z.object({ currency: word, total: amount }).nullable(),
  })
  .nullable() satisfies z.ZodType<AwsBudget | null>;

export const AwsAgainstBudget = () => (
  <Suspense fallback={null}>
    <Loaded />
  </Suspense>
);

async function Loaded() {
  const read = await readCommercial(
    "admin_finance_aws_budget",
    Budget,
    await requestLogger(),
    async (deadline) =>
      await (
        await serverClient()
      )
        .rpc("admin_finance_aws_budget")
        .retry(false)
        .abortSignal(deadline),
  );
  if (read.kind === "missing") return null;
  const words = read.kind === "ok" ? awsWords(read.data, dateIn("UTC", new Date())) : null;
  return (
    <div className="border-admin-line flex flex-col gap-2 border-b px-4 py-3">
      <h3 className="text-admin-ink-muted text-xs font-semibold">{c.title}</h3>
      {!words ? (
        <p role="status" className="text-admin-error">
          {c.failed}
        </p>
      ) : (
        <>
          {words.figure ? (
            <p>
              <b className="text-xl font-semibold tabular-nums">{words.figure}</b> {words.of}
            </p>
          ) : null}
          {words.share === null ? null : <Bar value={words.share} />}
          {words.warning ? (
            <p
              className={`${words.past ? "text-admin-error" : "text-admin-warning"} font-semibold`}
            >
              {words.warning}
            </p>
          ) : null}
          <p className="text-admin-ink-muted text-xs">{words.note}</p>
        </>
      )}
    </div>
  );
}
