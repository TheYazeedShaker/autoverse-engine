// node --test scripts/bundle-check.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { ceilingFor, entryChunks, judge, KB, measureApp, pageRoute } from "./bundle-check.mjs";

test("pageRoute keeps pages and drops route handlers", () => {
  assert.equal(pageRoute("/page"), "/");
  assert.equal(pageRoute("/sign-in/verify/page"), "/sign-in/verify");
  assert.equal(pageRoute("/auth/callback/route"), null);
  assert.equal(pageRoute("/favicon.ico/route"), null);
});

test("ceilingFor: a route's own ceiling, else the app's default, else none", () => {
  assert.equal(ceilingFor({ default: 300, routes: { "/": 180 } }, "/"), 180);
  assert.equal(ceilingFor({ default: 300, routes: { "/": 180 } }, "/x"), 300);
  assert.equal(ceilingFor({ routes: { "/": 180 } }, "/x"), null);
});

test("judge: at the ceiling passes, one byte over fails, no ceiling fails", () => {
  assert.equal(judge("/", 300 * KB, 300).ok, true);
  assert.deepEqual(judge("/", 300 * KB + 1, 300), { route: "/", bytes: 300 * KB + 1, ceilingKb: 300, ok: false, why: "over" });
  assert.equal(judge("/", 1, null).why, "no ceiling");
});

test("entryChunks reads every segment's chunks from a client-reference manifest", () => {
  const source = `globalThis.__RSC_MANIFEST=(globalThis.__RSC_MANIFEST||{});globalThis.__RSC_MANIFEST["/x/page"]={"entryJSFiles":{"[project]/app/layout":["static/chunks/a.js","static/chunks/b.js"],"[project]/app/x/page":["static/chunks/b.js","static/chunks/c.js"]}};`;
  assert.deepEqual([...entryChunks(source)].sort(), ["static/chunks/a.js", "static/chunks/b.js", "static/chunks/c.js"]);
});

test("measureApp sums each page's root and entry chunks, gzipped, counting a shared chunk once", () => {
  const app = mkdtempSync(path.join(os.tmpdir(), "bundle-check-"));
  try {
    const next = path.join(app, ".next");
    mkdirSync(path.join(next, "static", "chunks"), { recursive: true });
    mkdirSync(path.join(next, "server", "app", "x"), { recursive: true });
    const chunk = (name, size) => {
      const body = "x".repeat(size);
      writeFileSync(path.join(next, "static", "chunks", name), body);
      return gzipSync(body).length;
    };
    const root = chunk("root.js", 5000);
    const page = chunk("page.js", 9000);
    writeFileSync(path.join(next, "build-manifest.json"), JSON.stringify({ rootMainFiles: ["static/chunks/root.js"] }));
    writeFileSync(
      path.join(next, "app-path-routes-manifest.json"),
      JSON.stringify({ "/x/page": "/x", "/api/route": "/api" }),
    );
    writeFileSync(
      path.join(next, "server", "app", "x", "page_client-reference-manifest.js"),
      `globalThis.__RSC_MANIFEST={"/x/page":{"entryJSFiles":{"a":["static/chunks/page.js","static/chunks/root.js"]}}};`,
    );
    assert.deepEqual(measureApp(app), [{ route: "/x", bytes: root + page, files: 2 }]);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});
