import type { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { Logger } from "../log";

// One commercial read (A15's functions), as the signed-in person: one try, a deadline, its shape
// checked. The database decides who may read and which amounts they get. Logs carry the function's name
// and a reason code: never a row, an id, a name or an amount.

/** missing: the database doesn't have the function yet. not_found: no such client. */
export type ReadFailure = "missing" | "refused" | "not_found" | "failed";
export type Read<T> = { kind: "ok"; data: T } | { kind: ReadFailure };

const FAILURES: Record<string, ReadFailure> = {
  PGRST202: "missing",
  "42501": "refused",
  PT404: "not_found",
};

interface Answer {
  data: unknown;
  error: { code?: string } | null;
}

/** `call` names its function itself, so the grants' contract test can read it. */
export async function readCommercial<T>(
  name: string,
  schema: z.ZodType<T>,
  log: Logger,
  call: (deadline: AbortSignal) => PromiseLike<Answer>,
): Promise<Read<T>> {
  const failed = (kind: ReadFailure, reason: string): Read<T> => {
    log(kind === "failed" ? "error" : "warn", "commercial_read_failed", { read: name, reason });
    return { kind };
  };
  try {
    const { data, error } = await call(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) return failed(FAILURES[error.code ?? ""] ?? "failed", error.code || "unreachable");
    const parsed = schema.safeParse(data);
    return parsed.success ? { kind: "ok", data: parsed.data } : failed("failed", "shape");
  } catch (err) {
    return failed("failed", err instanceof Error ? err.name : "unknown");
  }
}
