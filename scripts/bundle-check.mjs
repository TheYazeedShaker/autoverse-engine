#!/usr/bin/env node
// The route ceilings of D31 (docs/merge-map/decisions.md): initial JS per route, gzipped. Run after
// `next build`, from the repository root:
//
//   node scripts/bundle-check.mjs apps/admin apps/consumer
//
// For each page route of each app it adds up the JavaScript a first visit loads: Next's root chunks
// (build-manifest.json rootMainFiles) and every chunk the route's client-reference manifest lists for
// its segments (layout, page, error and not-found boundaries). That is an upper bound: a chunk the
// browser might load later is counted now. Polyfills are left out (modern browsers skip them, as
// `nomodule`). Each file is gzipped (zlib's default level) and the sizes summed.
//
// Prints one line per route and exits 1 if any route is over its ceiling, has no ceiling, or the build
// output can't be read. Reads only the apps' .next folders and scripts/bundle-ceilings.json.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { gzipSync } from "node:zlib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const KB = 1024;

/** `/sign-in/page` → `/sign-in`; route handlers (`/x/route`) and non-pages → null. */
export function pageRoute(entry) {
  if (!entry.endsWith("/page")) return null;
  const route = entry.slice(0, -"/page".length);
  return route === "" ? "/" : route;
}

/** The ceiling for a route, in KB, or null when the app gives it none. */
export function ceilingFor(appCeilings, route) {
  const own = appCeilings.routes?.[route];
  if (typeof own === "number") return own;
  return typeof appCeilings.default === "number" ? appCeilings.default : null;
}

/** The verdict for one route. */
export function judge(route, bytes, ceilingKb) {
  if (ceilingKb === null) return { route, bytes, ceilingKb, ok: false, why: "no ceiling" };
  const ok = bytes <= ceilingKb * KB;
  return { route, bytes, ceilingKb, ok, why: ok ? "" : "over" };
}

/** Reads `.next/server/app/<route>/page_client-reference-manifest.js` → the chunk files it lists. */
export function entryChunks(manifestSource) {
  const sandbox = { globalThis: {} };
  vm.runInNewContext(manifestSource, sandbox, { timeout: 1000 });
  const manifests = sandbox.globalThis.__RSC_MANIFEST ?? {};
  const files = new Set();
  for (const manifest of Object.values(manifests)) {
    for (const chunks of Object.values(manifest.entryJSFiles ?? {})) {
      for (const chunk of chunks) files.add(chunk);
    }
  }
  return files;
}

function gzipSize(file, cache) {
  if (!cache.has(file)) cache.set(file, gzipSync(readFileSync(file)).length);
  return cache.get(file);
}

export function measureApp(appDir) {
  const next = path.join(appDir, ".next");
  const build = JSON.parse(readFileSync(path.join(next, "build-manifest.json"), "utf8"));
  const routes = JSON.parse(readFileSync(path.join(next, "app-path-routes-manifest.json"), "utf8"));
  const cache = new Map();
  const results = [];
  for (const entry of Object.keys(routes)) {
    const route = pageRoute(entry);
    if (!route) continue;
    const manifestPath = path.join(next, "server", "app", `${entry}_client-reference-manifest.js`);
    if (!existsSync(manifestPath)) throw new Error(`no client manifest for ${route} (${manifestPath})`);
    const files = new Set(build.rootMainFiles ?? []);
    for (const file of entryChunks(readFileSync(manifestPath, "utf8"))) files.add(file);
    let bytes = 0;
    for (const file of files) bytes += gzipSize(path.join(next, file), cache);
    results.push({ route, bytes, files: files.size });
  }
  return results.sort((a, b) => a.route.localeCompare(b.route));
}

function main(apps) {
  const ceilings = JSON.parse(readFileSync(path.join(ROOT, "scripts", "bundle-ceilings.json"), "utf8"));
  let failed = false;
  for (const app of apps) {
    const appCeilings = ceilings[app];
    if (!appCeilings) {
      console.error(`${app}: no entry in scripts/bundle-ceilings.json`);
      failed = true;
      continue;
    }
    const ignore = new Set(appCeilings.ignore ?? []);
    let measured;
    try {
      measured = measureApp(path.join(ROOT, app));
    } catch (err) {
      console.error(`${app}: can't read the build output (run next build first): ${err.message}`);
      failed = true;
      continue;
    }
    console.log(`${app}`);
    for (const { route, bytes } of measured) {
      if (ignore.has(route)) continue;
      const verdict = judge(route, bytes, ceilingFor(appCeilings, route));
      const kb = (bytes / KB).toFixed(1).padStart(7);
      const ceiling = verdict.ceilingKb === null ? "   none" : String(verdict.ceilingKb).padStart(7);
      console.log(`  ${verdict.ok ? "ok  " : "FAIL"} ${kb} KB of ${ceiling} KB  ${route}${verdict.why ? `  (${verdict.why})` : ""}`);
      if (!verdict.ok) failed = true;
    }
  }
  if (failed) {
    console.error("bundle check failed: a route is over its D31 ceiling or has none");
    process.exit(1);
  }
  console.log("bundle check passed");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const apps = process.argv.slice(2);
  if (apps.length === 0) {
    console.error("usage: node scripts/bundle-check.mjs <app dir>...  (e.g. apps/admin apps/consumer)");
    process.exit(2);
  }
  main(apps);
}
