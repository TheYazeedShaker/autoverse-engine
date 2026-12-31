import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readGrants } from "../../e2e/fake-stack/grants.mjs";
import { scanSource, type Read, type ScanProblem } from "./reads";

// The admin's reads against the migrations' grants. The admin reads the database as the signed-in
// person (their JWT), so on the live project it reads only what a migration grants `authenticated`
// by name: the live project's default privileges give it nothing on a new public table, and CI's
// local stack used to give it everything, which is how a missing grant passed every test and failed
// live. So every column the admin selects, filters on or orders by, in its own code and in the
// workspace packages it runs, must be granted to authenticated by name, by column or for the whole
// table, and every function it calls must have EXECUTE granted to authenticated by name.
//
// A failure names the file, the line, the table and the column. The fix is a G-db migration that
// grants it by name (supabase/README.md), never a wider grant.

const ADMIN = fileURLToPath(new URL("../..", import.meta.url));
const REPO = path.resolve(ADMIN, "../..");
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".turbo",
  "e2e",
  "dist",
  "build",
  "storybook-static",
  "test-results",
  "playwright-report",
]);
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const NOT_RUN = /\.(?:test|spec|stories)\.[cm]?[jt]sx?$|\.d\.[cm]?ts$/;

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(name)) files.push(...sourceFiles(full));
    } else if (SOURCE.test(name) && !NOT_RUN.test(name)) files.push(full);
  }
  return files;
}

/** The workspace packages the admin depends on, as folders. */
function workspacePackages(): string[] {
  const pkg = JSON.parse(readFileSync(path.join(ADMIN, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const wanted = Object.entries(pkg.dependencies ?? {})
    .filter(([, version]) => version.startsWith("workspace:"))
    .map(([name]) => name);
  const root = path.join(REPO, "packages");
  const dirs: string[] = [];
  for (const name of readdirSync(root)) {
    const manifest = path.join(root, name, "package.json");
    try {
      const { name: pkgName } = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string };
      if (pkgName && wanted.includes(pkgName)) dirs.push(path.join(root, name));
    } catch {
      // A folder without a package.json is not a package.
      continue;
    }
  }
  if (dirs.length !== wanted.length)
    throw new Error(`found ${dirs.length} of the admin's ${wanted.length} workspace packages`);
  return dirs;
}

const rel = (file: string) => path.relative(REPO, file).split(path.sep).join("/");
const files = [ADMIN, ...workspacePackages()].flatMap(sourceFiles);
const reads: Read[] = [];
const problems: ScanProblem[] = [];
for (const file of files) {
  const scanned = scanSource(readFileSync(file, "utf8"), rel(file));
  reads.push(...scanned.reads);
  problems.push(...scanned.problems);
}
const grants = readGrants({ role: "authenticated" });
/** Asked with the public key and no session, for somebody who isn't signed in: granted to anon, and to nobody else. */
const visitors = readGrants({ role: "anon" });
const FOR_VISITORS = ["apps/admin/app/report/read.ts public.client_report_by_link"];

describe("the admin reads only what the migrations grant authenticated by name", () => {
  it("scans the admin and the workspace packages it runs", () => {
    expect(files.some((f) => rel(f).startsWith("apps/admin/lib/"))).toBe(true);
    expect(files.some((f) => rel(f).startsWith("packages/ui/"))).toBe(true);
  });

  it("finds the reads it must (the scan is not blind)", () => {
    const tables = reads.filter((r) => r.kind === "table");
    const profile = tables.find(
      (r) => r.table === "public.profiles" && r.file === "apps/admin/lib/auth/staff.ts",
    );
    expect(profile?.columns.map((c) => `${c.use}:${c.name}`)).toEqual(
      expect.arrayContaining([
        "filter:id",
        "select:active",
        "select:brand_id",
        "select:brand_role",
        "select:display_name",
        "select:platform_role",
      ]),
    );
    expect(
      tables.some(
        (r) =>
          r.table === "public.brand_markets" &&
          r.columns.some((c) => c.use === "select" && c.name === "market_code"),
      ),
    ).toBe(true);
    const rpcs = reads.filter((r) => r.kind === "rpc").map((r) => `${r.file} ${r.fn}`);
    expect(rpcs).toContain("apps/admin/lib/auth/staff.ts public.staff_role_for");
    expect(rpcs).toContain("apps/admin/lib/auth/access.ts public.admin_role_matrix");
  });

  it("reads every query it finds (nothing built at run time, no unknown method, no write)", () => {
    expect(problems.map((p) => `${p.file}:${p.line} ${p.message}`)).toEqual([]);
  });

  it("every column the admin selects, filters on or orders by is granted by name", () => {
    const refused: string[] = [];
    for (const read of reads) {
      if (read.kind !== "table") continue;
      for (const col of read.columns) {
        if (grants.canSelect(col.table, col.name)) continue;
        const granted = grants.selectable(col.table);
        refused.push(
          `${read.file}:${read.line} ${col.use}s ${col.table}.${col.name}, which no migration ` +
            `grants to authenticated by name (granted: ${
              granted === "all" ? "every column" : granted.join(", ") || "nothing"
            })`,
        );
      }
    }
    expect(refused).toEqual([]);
  });

  it("every function the admin calls has EXECUTE granted by name", () => {
    const refused = reads
      .filter(
        (r) =>
          r.kind === "rpc" &&
          !(FOR_VISITORS.includes(`${r.file} ${r.fn}`) ? visitors : grants).canExecute(r.fn),
      )
      .map(
        (r) =>
          `${r.file}:${r.line} calls ${r.kind === "rpc" ? r.fn : ""}, which no migration grants ` +
          "EXECUTE to authenticated by name",
      );
    expect(refused).toEqual([]);
  });
});
