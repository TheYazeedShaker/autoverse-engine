// Structured logging for the admin, the same shape as the consumer's and services/shared/log.ts:
// one JSON line per event, carrying the request's trace id. Callers pass reason codes, areas and
// route paths, never a token, an email, a user id or a claim (no PII in logs).

export type LogLevel = "info" | "warn" | "error";
export type Logger = (level: LogLevel, event: string, fields?: Record<string, unknown>) => void;

export function logger(service: string, traceId: string): Logger {
  return (level, event, fields = {}) => {
    const line = JSON.stringify({ level, event, service, trace_id: traceId, ...fields });
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    // eslint-disable-next-line no-console -- info lines are the structured log stream (stdout)
    else console.log(line);
  };
}

const TRACE_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** The platform's request id when there is one, so app logs join the edge's; else a fresh one. */
export function traceIdFrom(headers: Pick<Headers, "get">): string {
  for (const name of ["x-vercel-id", "x-request-id"]) {
    const value = headers.get(name);
    if (value && TRACE_ID.test(value)) return value;
  }
  return crypto.randomUUID();
}

/** The header the proxy sets so pages and route handlers log under the same trace id. */
export const TRACE_HEADER = "x-admin-trace-id";
/** The path that was asked for, on the request the page renders from. The proxy always sets it. */
export const PATH_HEADER = "x-admin-path";
