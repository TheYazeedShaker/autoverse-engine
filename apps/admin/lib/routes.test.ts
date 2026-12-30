import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AREAS, entryAt } from "./areas";
import { isPublicPath, PUBLIC_PATHS, routeAt, safeNext, STAFF_ROUTES, withNext } from "./routes";

const APP = fileURLToPath(new URL("../app/", import.meta.url));

/** Every page and route handler under app/, as [route path, file]. */
function appRoutes(dir = APP): [string, string][] {
  const found: [string, string][] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...appRoutes(full));
    else if (entry.name === "page.tsx" || entry.name === "route.ts") {
      // A folder in brackets groups pages under one layout and is no part of their address.
      const rel = path
        .relative(APP, dir)
        .split(path.sep)
        .filter((part) => !/^[(].*[)]$/.test(part))
        .join("/");
      found.push([rel ? `/${rel}` : "/", full]);
    }
  }
  return found;
}

/** Every file under app/ that declares server actions ("use server" at the top). */
function serverActionFiles(dir = APP): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...serverActionFiles(full));
    else if (/[.]tsx?$/.test(entry.name) && /^["']use server["']/.test(readFileSync(full, "utf8")))
      found.push(full);
  }
  return found;
}

describe("every page and route handler", () => {
  const routes = appRoutes();

  it("has no dot in any route, so the proxy (which skips paths with a dot) runs for every one", () => {
    for (const [route] of routes) expect(route).not.toContain(".");
  });

  it("finds the app's pages", () => {
    expect(routes.length).toBeGreaterThan(10);
  });

  it.each(routes)("%s is either public or guarded by its own STAFF_ROUTES entry", (route, file) => {
    const source = readFileSync(file, "utf8");
    if (isPublicPath(route)) {
      expect(source).not.toMatch(/requireStaff\(/);
      return;
    }
    const entry = Object.entries(STAFF_ROUTES).find(([, r]) => r.path === route);
    expect(entry, `${route} has no STAFF_ROUTES entry`).toBeDefined();
    expect(source).toContain(`requireStaff(STAFF_ROUTES.${entry?.[0]})`);
  });

  it.each(Object.entries(STAFF_ROUTES))("STAFF_ROUTES.%s has its page", (_key, route) => {
    expect(routes.map(([r]) => r)).toContain(route.path);
  });

  it("has no path both public and staff", () => {
    for (const route of Object.values(STAFF_ROUTES)) expect(isPublicPath(route.path)).toBe(false);
  });
});

describe("the fifteen areas", () => {
  // A route handler (a picture, say) isn't a page: it answers with data, under its area's own path.
  const pages = new Set(
    appRoutes()
      .filter(([, file]) => file.endsWith("page.tsx"))
      .map(([route]) => route),
  );

  it.each(AREAS)("$area has one page, at the sidebar's path, guarded by its own area", (entry) => {
    const routes = Object.values(STAFF_ROUTES).filter((r) => r.area === entry.area);
    expect(routes.filter((r) => pages.has(r.path))).toEqual([
      { path: entry.path, area: entry.area, access: "r" },
    ]);
    for (const other of routes.filter((r) => !pages.has(r.path)))
      expect(other.path.startsWith(`${entry.path}/`), other.path).toBe(true);
  });

  it.each(AREAS)(
    "$area's page renders the shell for its own area, or leads to the page it is inside",
    (entry) => {
      const [key] = Object.entries(STAFF_ROUTES).find(([, r]) => r.area === entry.area) ?? [];
      const file = appRoutes().find(([r, f]) => r === entry.path && f.endsWith("page.tsx"))?.[1];
      const source = readFileSync(file ?? "", "utf8");
      // The bell is the shell's, and its alerts are as new as the page that brings them.
      // Each way a page is drawn brings them, not only the one while it is switched off.
      if (!entry.inside)
        expect(source.match(/<AlertBell staff={staff} \/>/g)).toHaveLength(
          source.match(/return \(?\s*</g)?.length ?? 0,
        );
      // The shell is the layout's, which every page in (admin) has; one outside it has no shell.
      expect(file?.includes(`${path.sep}(admin)${path.sep}`)).toBe(!entry.inside);
      expect(source).toContain(`requireStaff(STAFF_ROUTES.${key})`);
      // One inside another page sends people there, after its own guard.
      expect(source).toContain(entry.inside ? "redirect(" : `area="${entry.area}"`);
    },
  );
});

describe("the shell's layout", () => {
  const source = readFileSync(path.join(APP, "(admin)", "layout.tsx"), "utf8");

  it("runs the guard of the page that was asked for before it draws anything", () => {
    expect(source.indexOf("await requireStaff(routeAt(")).toBeGreaterThan(0);
    expect(source.indexOf("await requireStaff(")).toBeLessThan(source.indexOf("<AdminShell"));
  });

  it("is no page's guard: a path that isn't listed is only ever let into the frame", () => {
    for (const route of Object.values(STAFF_ROUTES)) expect(routeAt(route.path)).toEqual(route);
    for (const path of [null, "", "/system/", "/nope", "//system"])
      expect(routeAt(path)).toEqual({ path: "/", area: null, access: "r" });
  });

  it("has a page-shaped loading state for every page in it", () => {
    const pages = appRoutes().filter(([, f]) => f.includes("(admin)") && f.endsWith("page.tsx"));
    expect(pages.length).toBeGreaterThan(10);
    for (const [route, file] of pages) {
      const area = entryAt(route)?.id;
      const loading = readFileSync(path.join(path.dirname(file), "loading.tsx"), "utf8");
      expect(loading, route).toContain(`<AreaLoading area="${area}" />`);
    }
  });
});

describe("every link inside the shell", () => {
  /** Shown before anybody is signed in, or without the shell. */
  const OUTSIDE = [
    "app/welcome/page.tsx",
    "components/email-link-form.tsx",
    "components/link.tsx",
    "components/set-password-form.tsx",
    "components/sign-in-form.tsx",
    "components/status-screen.tsx",
  ];
  const ROOT = path.join(APP, "..");
  const sources = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
      .map((f) => [`${dir}/${f.split(path.sep).join("/")}`] as const),
  );

  it.each(sources)("%s shows that it was pressed: no link or form of Next's on its own", (file) => {
    const source = readFileSync(path.join(ROOT, file), "utf8");
    if (!OUTSIDE.includes(file)) expect(source).not.toMatch(/from "next\/link"/);
    if (source.includes('from "next/form"'))
      // FilterGo says it too, for a filter that applies by itself.
      expect(source.split(/<FormGoing \/>|<FilterGo\b/).length).toBe(
        source.split("<Form\n").length + source.split("<Form ").length - 1,
      );
  });
});

describe("every server action", () => {
  const files = serverActionFiles();

  it("finds the set-password action", () => {
    expect(files.map((f) => path.basename(path.dirname(f)))).toContain("set-password");
  });

  it.each(files)("%s runs the full guard itself (an action is a route of its own)", (file) => {
    expect(readFileSync(file, "utf8")).toMatch(/evaluateStaff[(]|requireStaff[(]/);
  });
});

describe("safeNext", () => {
  it.each(Object.values(STAFF_ROUTES).map((r) => r.path))("keeps the staff path %s", (p) => {
    expect(safeNext(p)).toBe(p);
  });

  it.each([
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/",
    "/system/",
    "/system?x=1",
    "/SYSTEM",
    " /system",
    "/sign-in",
    "/sign-out",
    "",
    undefined,
    null,
    ["/system"],
  ])("sends %j home", (value) => {
    expect(safeNext(value)).toBe("/");
  });
});

describe("withNext", () => {
  it("adds a known next and drops anything else", () => {
    expect(withNext("/sign-in", "/system")).toBe("/sign-in?next=%2Fsystem");
    expect(withNext("/sign-in", "/")).toBe("/sign-in");
    expect(withNext("/sign-in", "//evil.example")).toBe("/sign-in");
  });
});

describe("isPublicPath", () => {
  it.each(PUBLIC_PATHS)("%s is public", (p) => expect(isPublicPath(p)).toBe(true));
  it.each(["/", "/system", "/set-password", "/sign-in/", "/sign-in/other", "/no-access/x"])(
    "%s is not",
    (p) => expect(isPublicPath(p)).toBe(false),
  );
});
