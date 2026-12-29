// The catalogue-check job (A11; docs/runbooks/catalogue-import.md): reads today's car files from the
// private data repository and what the tables hold now, works out what an import would do, and stores
// that plan with its report. It writes no car: only an owner's approval does, in the database.
//
// The repository is read at one commit, in two requests: which commit the branch is at, then that
// commit as one compressed file. A wrong setting or wrong files are stored as the check's answer at
// once, since trying again won't help; anything else fails the job, which is tried again.
//
// Logs carry a commit, counts and codes: never a car, a price or the token.
import { checkCars } from "../../packages/catalogue-import/src/check.mjs";
import type { Snapshot } from "../../packages/catalogue-import/src/snapshot.mjs";
import { SourceError } from "../../packages/catalogue-import/src/sources.mjs";
import type { Handler } from "./handlers.ts";
import { collect, untar } from "./untar.ts";

export interface CatalogueConfig {
  /** "owner/name" of the data repository. */
  repo?: string;
  /** A fine-grained token for that repository alone, Contents: read-only. */
  token?: string;
  branch?: string;
}

/** What public.catalogue_import_snapshot returns. */
export interface CatalogueNow {
  hash: string;
  snapshot: Record<string, unknown>;
}

const DATA = "backend/data/";
/** The owner's answers (which market a price is for, Arabic names), beside the data in the repository. */
const ANSWERS = "import/answers.json";
const TIMEOUT_MS = 10_000;
/** Today's repository is under 1 MB compressed and 5 MB unpacked. */
const MAX_DOWNLOAD = 20 * 1024 * 1024;
const MAX_UNPACKED = 60 * 1024 * 1024;

/** Why a check can't be done, as public.catalogue_imports.reason. */
class CheckFailed extends Error {
  constructor(readonly reason: "not_connected" | "source_refused" | "source_invalid") {
    super(reason);
  }
}

export const catalogueCheck: Handler = async (
  payload,
  { store, log, catalogue, routing, signal },
) => {
  const id = String(payload.import_id);
  try {
    const { repo, token, branch = "main" } = catalogue;
    if (!repo || !token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new CheckFailed("not_connected");
    const get = (path: string, accept: string) =>
      request(routing.fetch, `https://api.github.com/repos/${repo}/${path}`, token, accept, signal);

    const commit = new TextDecoder()
      .decode(await get(`commits/${encodeURIComponent(branch)}`, "application/vnd.github.sha"))
      .trim();
    if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error("the data repository gave no commit");
    const files = await untar(await get(`tarball/${commit}`, "application/vnd.github+json"), {
      keep: (path) => path === ANSWERS || (path.startsWith(DATA) && path.endsWith(".json")),
      maxBytes: MAX_UNPACKED,
    });
    const texts = new Map(
      [...files].flatMap(([path, text]) =>
        path.startsWith(DATA) ? [[path.slice(DATA.length), text] as const] : [],
      ),
    );

    const now = await store.catalogueSnapshot();
    const result = checkCars({
      texts,
      answers: files.get(ANSWERS),
      now: { hash: now.hash, snapshot: now.snapshot as unknown as Snapshot },
    });
    const status = await store.storeCatalogueCheck(id, { ...result, source_commit: commit });
    log("info", "catalogue_check_stored", {
      import_id: id,
      status,
      source_commit: commit,
      files: texts.size,
      needs_owner: result.report.needsOwner.length,
      disagreements: result.report.disagreements.length,
    });
  } catch (error) {
    const reason =
      error instanceof CheckFailed
        ? error.reason
        : error instanceof SourceError
          ? "source_invalid"
          : null;
    if (reason === null) throw error;
    log("error", "catalogue_check_failed", { import_id: id, reason });
    await store.storeCatalogueCheck(id, { reason });
  }
};

/** One GET, bounded in time and size. fetch drops the token when GitHub sends us on to its file host. */
async function request(
  fetcher: typeof fetch,
  url: string,
  token: string,
  accept: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const response = await fetcher(url, {
    headers: {
      accept,
      authorization: `Bearer ${token}`,
      "user-agent": "engine-job-worker",
      "x-github-api-version": "2022-11-28",
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    // 401 and 404: the token, the name or the branch. 403 can also be GitHub asking us to wait.
    const limited =
      response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0";
    if ([401, 403, 404].includes(response.status) && !limited)
      throw new CheckFailed("source_refused");
    throw new Error(`the data repository answered ${response.status}`);
  }
  return collect(response.body, MAX_DOWNLOAD);
}
