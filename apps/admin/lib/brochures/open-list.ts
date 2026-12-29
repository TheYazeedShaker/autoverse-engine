import "server-only";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import type { Logger } from "../log";

// The brochures the brochure site draws from its own files. They are live with no published row in the
// database, so the site lists them: brand, model, market and address, nothing else. Where the site is comes
// from a setting (ADMIN_SHOWCASE_URL). One answer is kept ten minutes for everyone; a failed one isn't kept.

const PATH = "/data/brochures/open-list.json";
const TIMEOUT_MS = 3000;
const KEEP_SECONDS = 600;

/** A page's address on the site; anything else is never made into a link. */
export const PAGE_ADDRESS = /^\/brands\/[a-z0-9-]{1,80}\/[a-z0-9-]{1,80}$/;

export const OpenList = z.object({
  list: z.literal(1),
  brochures: z
    .array(
      z.object({
        brand: z.string().max(80),
        model: z.string().max(80),
        market: z.string().regex(/^[A-Z]{2}$/),
        address: z.string().regex(PAGE_ADDRESS),
      }),
    )
    .max(1000),
});
export type OpenBrochure = z.output<typeof OpenList>["brochures"][number];

/** The setting as an https origin, or null. */
export function brochureSite(value = process.env.ADMIN_SHOWCASE_URL): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    // A test's own server has no certificate.
    const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
    return url.protocol === "https:" || local ? url.origin : null;
  } catch {
    return null;
  }
}

class ListError extends Error {}

const read = unstable_cache(
  async (site: string): Promise<OpenBrochure[]> => {
    const answer = await fetch(`${site}${PATH}`, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok) throw new ListError(`http_${answer.status}`);
    const parsed = OpenList.safeParse(await answer.json());
    if (!parsed.success) throw new ListError("shape");
    return parsed.data.brochures;
  },
  ["admin-open-brochures-1"],
  { revalidate: KEEP_SECONDS },
);

export async function readOpenList(log: Logger): Promise<OpenBrochure[] | "not_connected" | null> {
  const site = brochureSite();
  if (!site) return "not_connected";
  try {
    return await read(site);
  } catch (err) {
    const reason =
      err instanceof ListError ? err.message : err instanceof Error ? err.name : "unknown";
    log("error", "brochures_read_failed", { source: "open_list", reason });
    return null;
  }
}
