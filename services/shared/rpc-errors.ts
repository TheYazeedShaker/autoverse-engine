// How a staff RPC's failure, as PostgREST reports it, becomes the answer the admin sees. Shared by
// the staff functions (admin-mutate, staff-admin).
//
// The RPCs raise with an SQLSTATE and a clear sentence written for staff (A4a; supabase/README.md,
// "How to add a write (staff)"). Those sentences are passed on, trimmed. Anything else (a Postgres
// or PostgREST internal error, a missing function, a constraint) is a 500 with one generic sentence
// and the trace id: its message can quote SQL, table names or values, so it never leaves here.

export interface MappedError {
  status: number;
  error: string;
}

/** SQLSTATE (or PostgREST code) → HTTP status, for the codes the RPCs raise on purpose. */
export const RPC_ERROR_STATUS: Readonly<Record<string, number>> = {
  "42501": 403, // require_staff: not signed in, below aal2, no staff profile, role/area refused
  PT404: 404, // no such row
  PT409: 409, // the row is in the wrong state (e.g. a live brand)
  PT429: 429, // take_staff_write: over the per-user limit
  "22023": 400, // a bad argument value
};

/** PostgREST's own refusals of the token itself (invalid, expired, or claims that don't verify). */
const TOKEN_CODES = new Set(["PGRST301", "PGRST302", "PGRST303"]);

export const GENERIC_ERROR = "Something went wrong. Nothing was changed by this step.";
export const SIGN_IN_AGAIN = "Your sign-in has expired or is not valid. Sign in again.";
export const NOT_AUTHORIZED = "Not authorized.";
const MAX_MESSAGE = 300;

export function mapRpcError(httpStatus: number, body: unknown): MappedError {
  const { code, message } = readError(body);
  if (code && TOKEN_CODES.has(code)) return { status: 401, error: SIGN_IN_AGAIN };
  const status = code ? RPC_ERROR_STATUS[code] : undefined;
  if (status === undefined) {
    if (httpStatus === 401) return { status: 401, error: SIGN_IN_AGAIN };
    return { status: 500, error: GENERIC_ERROR };
  }
  return { status, error: clearMessage(code!, message) };
}

function readError(body: unknown): { code?: string; message?: string } {
  if (body === null || typeof body !== "object") return {};
  const record = body as Record<string, unknown>;
  return {
    code: typeof record.code === "string" ? record.code : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
  };
}

/**
 * The RPC's own sentence, one line, capped. Postgres's own 42501 ("permission denied for function
 * ...", e.g. EXECUTE not granted) names an object, so it becomes the generic refusal instead.
 */
function clearMessage(code: string, message: string | undefined): string {
  const fallback = code === "42501" ? NOT_AUTHORIZED : "The request was refused.";
  if (!message) return fallback;
  if (code === "42501" && /^permission denied/i.test(message)) return NOT_AUTHORIZED;
  const oneLine = message.replace(/\s+/g, " ").trim();
  if (!oneLine) return fallback;
  return oneLine.length > MAX_MESSAGE ? `${oneLine.slice(0, MAX_MESSAGE - 1)}…` : oneLine;
}
