import { describe, expect, it } from "vitest";
import { parseSelectList, scanSource, type TableRead } from "./reads";

// The scanner the read contract test runs over the admin's source.

const scan = (src: string, file = "x.ts") => scanSource(src, file);
const columns = (src: string, file = "x.ts") =>
  scan(src, file)
    .reads.filter((r): r is TableRead => r.kind === "table")
    .flatMap((r) => r.columns.map((c) => `${c.use}:${c.table}.${c.name}`));
const problems = (src: string, file = "x.ts") => scan(src, file).problems.map((p) => p.message);
const STORED =
  "a .from() query stored, returned or passed on before it is awaited can be extended out of sight: await the whole chain where it is built";

describe("the read scanner", () => {
  it("reads a chain: its table, select list, filters and order", () => {
    const src = `
      const { data } = await supabase
        .from("profiles")
        .select("platform_role, brand_id")
        .eq("id", userId)
        .order("display_name", { ascending: true })
        .limit(1)
        .retry(false)
        .abortSignal(AbortSignal.timeout(5));`;
    expect(columns(src)).toEqual([
      "select:public.profiles.platform_role",
      "select:public.profiles.brand_id",
      "filter:public.profiles.id",
      "order:public.profiles.display_name",
    ]);
    expect(scan(src).reads[0]?.line).toBe(3);
    expect(scan(src).problems).toEqual([]);
  });

  it("resolves string constants of the same file", () => {
    const src = `
      const TABLE = "profiles";
      export const COLUMNS = "platform_role, created_at" as const;
      await supabase.from(TABLE).select(COLUMNS);`;
    expect(columns(src)).toEqual([
      "select:public.profiles.platform_role",
      "select:public.profiles.created_at",
    ]);
  });

  it("reads .schema() and .rpc()", () => {
    const src = `
      await supabase.schema("brochures").from("model_ids").select("id");
      await supabase.rpc("staff_role_for", { p_area: area }).retry(false);
      await supabase.schema("ops").rpc("ping");`;
    expect(columns(src)).toEqual(["select:brochures.model_ids.id"]);
    expect(scan(src).reads.filter((r) => r.kind === "rpc")).toMatchObject([
      { fn: "public.staff_role_for" },
      { fn: "ops.ping" },
    ]);
    expect(scan(src).problems).toEqual([]);
  });

  it("skips what isn't a query: Array.from, Buffer.from, Storage, comments and strings", () => {
    const src = `
      const rows = Array.from({ length: 3 }, (_, i) => i);
      const bytes = Buffer.from(await res.arrayBuffer());
      await supabase.storage.from("bucket").upload(path, bytes);
      // supabase.from("secret").select("x")
      /* supabase.rpc("hidden") */
      const message = "can't read the .from() call or the .rpc() call";`;
    expect(scan(src)).toEqual({ reads: [], problems: [] });
  });

  it("isn't thrown by a quote in a regular expression or in JSX text", () => {
    const src = `
      const quote = /'/;
      const other = /"/g;
      export const Note = () => <p>don't</p>;
      export async function read() {
        return await supabase.from("profiles").select("created_at");
      }`;
    expect(columns(src, "x.tsx")).toEqual(["select:public.profiles.created_at"]);
  });

  it("reads through type arguments, optional chaining, casts and .then()", () => {
    expect(
      columns(`await supabase.from<Row>("t").select<"a", R>("a").returns<R[]>().eq("b", 1);`),
    ).toEqual(["select:public.t.a", "filter:public.t.b"]);
    expect(columns(`await supabase?.from("t")?.select("a")?.eq("b", 1);`)).toEqual([
      "select:public.t.a",
      "filter:public.t.b",
    ]);
    // In an async function: at the top of a file with no import, `await (` parses as a call.
    expect(
      columns(`async function f() {
        await (supabase.from("t") as Builder).select("a")!.eq("b", 1);
      }`),
    ).toEqual(["select:public.t.a", "filter:public.t.b"]);
    const thenSrc = `supabase.from("t").select("a").eq("b", 1).then(use);`;
    expect(columns(thenSrc)).toEqual(["select:public.t.a", "filter:public.t.b"]);
    expect(problems(thenSrc)).toEqual([]);
  });

  it("refuses a query built in pieces, returned or passed on", () => {
    expect(problems(`const b = supabase.from("profiles"); await b.select("created_at");`)).toEqual([
      STORED,
    ]);
    expect(
      problems(`let q = supabase.from("t").select("id"); q = q.eq("created_at", x); await q;`),
    ).toEqual([STORED]);
    expect(problems(`function f() { return supabase.from("t").select("a"); }`)).toEqual([STORED]);
    expect(problems(`await Promise.all([supabase.from("t").select("a")]);`)).toEqual([STORED]);
    expect(problems(`const r = supabase.rpc("f");`)).toEqual([STORED.replace(".from()", ".rpc()")]);
  });

  it("reads a client of any name, reports a stored .schema() client, and parses JavaScript with JSX", () => {
    expect(columns(`await DB.from("profiles").select("created_at");`)).toEqual([
      "select:public.profiles.created_at",
    ]);
    expect(columns(`await Supabase.from("t").select("a");`)).toEqual(["select:public.t.a"]);
    expect(
      problems(`const app = supabase.schema("app"); await app.from("t").select("a");`),
    ).toEqual(["a .schema() client not followed by .from() or .rpc()"]);
    const jsx = `export const A = () => <p>don't</p>;
      export async function f() { await supabase.from("t").select("a"); }`;
    expect(columns(jsx, "x.mjs")).toEqual(["select:public.t.a"]);
    expect(columns(jsx, "x.jsx")).toEqual(["select:public.t.a"]);
  });

  it("refuses a constant it can't tie to one declaration", () => {
    expect(
      problems(`
        const COLS = "a";
        function f() { const COLS = "created_at"; }
        await supabase.from("t").select(COLS);`),
    ).toEqual(["can't read the select list of public.t"]);
    expect(
      problems(`
        const COLS = "a";
        async function f(COLS: string) { await supabase.from("t").select(COLS); }`),
    ).toEqual(["can't read the select list of public.t"]);
    expect(
      problems(`import { COLS } from "./cols"; await supabase.from("t").select(COLS);`),
    ).toEqual(["can't read the select list of public.t"]);
    expect(problems(`let COLS = "a"; await supabase.from("t").select(COLS);`)).toEqual([
      "can't read the select list of public.t",
    ]);
  });

  it("refuses what it can't read for certain, instead of skipping it", () => {
    expect(problems(`await supabase.from(name).select("a")`)).toEqual([
      "can't read the table name of a .from() query",
    ]);
    expect(problems(`await supabase.from("t").select(cols)`)).toEqual([
      "can't read the select list of public.t",
    ]);
    expect(problems('await supabase.from("t").select(`a, ${extra}`)')).toEqual([
      "can't read the select list of public.t",
    ]);
    expect(problems(`await supabase.from("t").select("a").eq(col, 1)`)).toEqual([
      "can't read the column of .eq() on public.t",
    ]);
    expect(problems(`await supabase.from("t").select("a").or("b.eq.1,c.eq.2")`)).toEqual([
      ".or() on public.t isn't modelled: extend lib/grants/reads.ts",
    ]);
    expect(problems(`await supabase.from("t").update({ a: 1 }).eq("id", 1)`)).toEqual([
      ".update() on public.t: writes as the signed-in person aren't modelled by this test",
    ]);
    expect(problems(`await supabase.from("t").limit(1)`)).toEqual([
      `a .from("t") query with no .select() isn't modelled`,
    ]);
    expect(problems(`await supabase.from("t").select("a").order("b", opts)`)).toEqual([
      ".order() on an embedded table isn't modelled (public.t)",
    ]);
    expect(problems(`await supabase.rpc(fnName)`)).toEqual([
      "can't read the function name of an .rpc() call",
    ]);
    expect(problems(`await supabase.rpc("f").eq("x", 1)`)).toEqual([
      `.eq() after .rpc("f") isn't modelled`,
    ]);
    expect(problems(`await supabase.schema(s).from("t").select("a")`)).toEqual([
      "can't read the schema of a .from() call",
    ]);
  });

  it("refuses an embedded resource: its join columns need SELECT too", () => {
    expect(
      problems(`await supabase.from("brands").select("id, brand_markets(market_code)")`),
    ).toEqual([
      `the embedded resource "brand_markets" isn't modelled: its join columns need SELECT on public.brands and public.brand_markets`,
    ]);
  });

  it("reads a select list: aliases, casts, JSON paths, embedded tables and *", () => {
    expect(
      parseSelectList(
        `id, name:display_name, created_at::text, meta->>x, brand:brands!fk(slug, name), *`,
        "public.profiles",
      ),
    ).toEqual({
      columns: [
        { table: "public.profiles", name: "id" },
        { table: "public.profiles", name: "display_name" },
        { table: "public.profiles", name: "created_at" },
        { table: "public.profiles", name: "meta" },
        { table: "public.brands", name: "slug" },
        { table: "public.brands", name: "name" },
        { table: "public.profiles", name: "*" },
      ],
      errors: [
        `the embedded resource "brands" isn't modelled: its join columns need SELECT on public.profiles and public.brands`,
      ],
    });
    expect(parseSelectList("count()", "public.t").errors).toEqual([
      `the aggregate "count()" in a select list isn't modelled`,
    ]);
  });

  it("an empty .select() is every column", () => {
    expect(columns(`await supabase.from("t").select()`)).toEqual(["select:public.t.*"]);
  });
});
