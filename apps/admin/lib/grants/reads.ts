// The admin's database calls, found in its source: every supabase-js `.from("table")` chain (the
// columns it selects, filters on and orders by) and every `.rpc("function")`. The read contract
// test (grants.contract.test.ts) checks them against the grants the migrations make by name. Pure
// text in, reads out: no file access, and nothing the app imports.
//
// It parses with the TypeScript compiler, so comments, strings, regular expressions, JSX text and
// type arguments are told apart from calls. It follows one shape: a chain awaited whole where it is
// built (`await supabase.from("t").select("a").eq("b", x)`), with string literals, or `const`
// strings declared once in the same file. Anything else it reports as a problem, which fails the
// contract test, rather than skipping it:
//   - a table, function, column or select list it can't read (built at run time, imported, or a
//     name declared more than once in the file);
//   - a query stored, returned or passed on before it is awaited (it could be extended out of
//     sight, as `q = q.eq(...)` does);
//   - a method it doesn't model (.or(), .match(), a write), an aggregate, an embedded resource
//     (the join columns need SELECT too) and .order() on an embedded table.
// What it does not check: the functions a policy calls as the reader, and USAGE on a schema other
// than public. The SQL tests run with the live default privileges cover those.

import ts from "typescript";

export type ColumnUse = "select" | "filter" | "order";

export interface TableRead {
  kind: "table";
  file: string;
  line: number;
  /** schema.table */
  table: string;
  columns: { table: string; name: string; use: ColumnUse }[];
}

export interface RpcRead {
  kind: "rpc";
  file: string;
  line: number;
  /** schema.function */
  fn: string;
}

export type Read = TableRead | RpcRead;

export interface ScanProblem {
  file: string;
  line: number;
  message: string;
}

// Methods that take a column as their first argument.
const COLUMN_FILTERS = new Set([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "like",
  "ilike",
  "likeAllOf",
  "likeAnyOf",
  "ilikeAllOf",
  "ilikeAnyOf",
  "is",
  "isDistinct",
  "in",
  "contains",
  "containedBy",
  "rangeGt",
  "rangeGte",
  "rangeLt",
  "rangeLte",
  "rangeAdjacent",
  "overlaps",
  "textSearch",
  "not",
  "filter",
]);
// Methods that name no column.
const NO_COLUMNS = new Set([
  "limit",
  "range",
  "single",
  "maybeSingle",
  "csv",
  "geojson",
  "explain",
  "abortSignal",
  "retry",
  "returns",
  "overrideTypes",
  "throwOnError",
  "setHeader",
]);
const WRITES = new Set(["insert", "update", "upsert", "delete"]);
// A promise's methods run the query: the chain ends there.
const CHAIN_END = new Set(["then", "catch", "finally"]);
const AGGREGATES = new Set(["count", "sum", "avg", "min", "max"]);
// Built-ins whose static .from() is not a query.
const NOT_A_CLIENT = new Set([
  "Array",
  "Buffer",
  "Int8Array",
  "Uint8Array",
  "Uint8ClampedArray",
  "Int16Array",
  "Uint16Array",
  "Int32Array",
  "Uint32Array",
  "Float32Array",
  "Float64Array",
  "BigInt64Array",
  "BigUint64Array",
]);
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Top-level comma-separated parts of a select list. */
function splitList(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

/**
 * A PostgREST select list's columns, by table: "a, b:c, d::text, rel(e, f), *". An alias, a cast
 * and a JSON path leave the column itself. An embedded resource's columns are listed under its
 * table, and it is also an error: PostgREST joins on the foreign key's columns, which need SELECT
 * on both tables, and this doesn't model them.
 */
export function parseSelectList(
  list: string,
  table: string,
): { columns: { table: string; name: string }[]; errors: string[] } {
  const columns: { table: string; name: string }[] = [];
  const errors: string[] = [];
  for (const raw of splitList(list)) {
    const item = raw.replace(/"/g, "").trim();
    if (item === "*") {
      columns.push({ table, name: "*" });
      continue;
    }
    const embed =
      /^(?:\.\.\.)?(?:[A-Za-z_][\w]*:)?([A-Za-z_][\w.]*)((?:![\w]+)*)\s*\(([\s\S]*)\)$/.exec(item);
    if (embed) {
      const name = embed[1] ?? "";
      if (AGGREGATES.has(name) || name.includes(".")) {
        errors.push(`the aggregate "${item}" in a select list isn't modelled`);
        continue;
      }
      const embedded = qualifyTable(name);
      const inner = parseSelectList(embed[3] ?? "", embedded);
      columns.push(...inner.columns);
      errors.push(
        `the embedded resource "${name}" isn't modelled: its join columns need SELECT on ${table} and ${embedded}`,
        ...inner.errors,
      );
      continue;
    }
    const column = (item.split("::")[0] ?? "").split(":").pop()?.split("->")[0]?.trim() ?? "";
    if (!IDENT.test(column)) {
      errors.push(`can't read the column "${item}" in a select list`);
      continue;
    }
    columns.push({ table, name: column });
  }
  return { columns, errors };
}

function qualifyTable(name: string, schema = "public"): string {
  return name.includes(".") ? name : `${schema}.${name}`;
}

/** An expression without the parentheses, `!`, `as` and `satisfies` around it. */
function unwrap(node: ts.Expression): ts.Expression {
  let n = node;
  while (
    ts.isParenthesizedExpression(n) ||
    ts.isNonNullExpression(n) ||
    ts.isAsExpression(n) ||
    ts.isSatisfiesExpression(n) ||
    ts.isTypeAssertionExpression(n)
  )
    n = n.expression;
  return n;
}

/** The outermost expression that is `node` with only wrappers around it. */
function outermost(node: ts.Expression): ts.Expression {
  let n = node;
  while (
    ts.isParenthesizedExpression(n.parent) ||
    ts.isNonNullExpression(n.parent) ||
    ts.isAsExpression(n.parent) ||
    ts.isSatisfiesExpression(n.parent) ||
    ts.isTypeAssertionExpression(n.parent)
  )
    n = n.parent;
  return n;
}

/**
 * Every name declared in the file, with the string value of each declaration that is a `const`
 * initialised with a string (null for any other declaration: a let, a parameter, an import...).
 */
function declarations(sf: ts.SourceFile): Map<string, (string | null)[]> {
  const found = new Map<string, (string | null)[]>();
  const add = (name: string, value: string | null) =>
    found.set(name, [...(found.get(name) ?? []), value]);
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const isConst =
        ts.isVariableDeclarationList(node.parent) && (node.parent.flags & ts.NodeFlags.Const) !== 0;
      const init = node.initializer ? unwrap(node.initializer) : undefined;
      const value =
        isConst && init && (ts.isStringLiteral(init) || ts.isNoSubstitutionTemplateLiteral(init))
          ? init.text
          : null;
      add(node.name.text, value);
    } else if (
      (ts.isParameter(node) ||
        ts.isBindingElement(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isImportSpecifier(node) ||
        ts.isNamespaceImport(node) ||
        ts.isImportClause(node) ||
        ts.isImportEqualsDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    ) {
      add(node.name.text, null);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** Every `.from()` chain and `.rpc()` call in one source file. */
export function scanSource(src: string, file: string): { reads: Read[]; problems: ScanProblem[] } {
  const kind = /\.tsx$/.test(file)
    ? ts.ScriptKind.TSX
    : /\.[mc]?ts$/.test(file)
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JSX; // .js, .jsx, .mjs, .cjs: JavaScript, with JSX allowed
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, kind);
  const names = declarations(sf);
  const reads: Read[] = [];
  const problems: ScanProblem[] = [];
  const lineOf = (node: ts.Node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const problem = (node: ts.Node, message: string) =>
    problems.push({ file, line: lineOf(node), message });

  /** A string argument's value: a literal, or a const of the file declared once. */
  const resolve = (arg: ts.Expression | undefined): string | null => {
    if (!arg) return null;
    const n = unwrap(arg);
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
    if (ts.isIdentifier(n)) {
      const values = names.get(n.text) ?? [];
      return values.length === 1 ? (values[0] ?? null) : null;
    }
    return null;
  };

  const handle = (call: ts.CallExpression, callee: ts.PropertyAccessExpression) => {
    const method = callee.name.text;
    const receiver = unwrap(callee.expression);
    // Array.from(), Buffer.from(), Uint8Array.from(): a built-in's static, not a query. And
    // supabase.storage.from(bucket), which is the Storage API. Any other receiver is a client.
    if (method === "from") {
      if (ts.isIdentifier(receiver) && NOT_A_CLIENT.has(receiver.text)) return;
      if (ts.isPropertyAccessExpression(receiver) && receiver.name.text === "storage") return;
    }
    const at = callee.name;

    // .schema("x") before .from() or .rpc().
    let schema = "public";
    if (
      ts.isCallExpression(receiver) &&
      ts.isPropertyAccessExpression(receiver.expression) &&
      receiver.expression.name.text === "schema"
    ) {
      const named = resolve(receiver.arguments[0]);
      if (named === null || !IDENT.test(named)) {
        problem(at, `can't read the schema of a .${method}() call`);
        return;
      }
      schema = named;
    }

    // The chain after the call: each method, up to the end of the expression.
    const chain: { method: string; args: readonly ts.Expression[]; at: ts.Node }[] = [];
    let current: ts.Expression = outermost(call);
    let ran = false;
    for (;;) {
      const access = current.parent;
      if (
        !ts.isPropertyAccessExpression(access) ||
        access.expression !== current ||
        !ts.isCallExpression(access.parent) ||
        access.parent.expression !== access
      )
        break;
      if (CHAIN_END.has(access.name.text)) {
        ran = true;
        break;
      }
      chain.push({ method: access.name.text, args: access.parent.arguments, at: access.name });
      current = outermost(access.parent);
    }
    if (!ran && !ts.isAwaitExpression(current.parent)) {
      problem(
        at,
        `a .${method}() query stored, returned or passed on before it is awaited can be extended out of sight: await the whole chain where it is built`,
      );
      return;
    }

    const name = resolve(call.arguments[0]);
    if (method === "rpc") {
      if (name === null || !IDENT.test(name)) {
        problem(at, "can't read the function name of an .rpc() call");
        return;
      }
      for (const c of chain)
        if (!NO_COLUMNS.has(c.method))
          problem(c.at, `.${c.method}() after .rpc("${name}") isn't modelled`);
      reads.push({ kind: "rpc", file, line: lineOf(at), fn: `${schema}.${name}` });
      return;
    }

    if (name === null || !IDENT.test(name)) {
      problem(at, "can't read the table name of a .from() query");
      return;
    }
    const table = `${schema}.${name}`;
    if (!chain.some((c) => c.method === "select" || WRITES.has(c.method))) {
      problem(at, `a .from("${name}") query with no .select() isn't modelled`);
      return;
    }
    const read: TableRead = { kind: "table", file, line: lineOf(at), table, columns: [] };
    for (const c of chain) {
      if (c.method === "select") {
        const list = c.args.length === 0 ? "*" : resolve(c.args[0]);
        if (list === null) {
          problem(c.at, `can't read the select list of ${table}`);
          continue;
        }
        const parsed = parseSelectList(list, table);
        for (const col of parsed.columns) read.columns.push({ ...col, use: "select" });
        for (const e of parsed.errors) problem(c.at, e);
      } else if (COLUMN_FILTERS.has(c.method) || c.method === "order") {
        const column = resolve(c.args[0])?.split("->")[0] ?? null;
        if (column === null || !IDENT.test(column)) {
          problem(c.at, `can't read the column of .${c.method}() on ${table}`);
          continue;
        }
        const options = c.args[1] ? unwrap(c.args[1]) : undefined;
        if (
          c.method === "order" &&
          options &&
          (!ts.isObjectLiteralExpression(options) ||
            options.properties.some(
              (p) =>
                !p.name ||
                !ts.isIdentifier(p.name) ||
                ["referencedTable", "foreignTable"].includes(p.name.text),
            ))
        ) {
          problem(c.at, `.order() on an embedded table isn't modelled (${table})`);
          continue;
        }
        read.columns.push({ table, name: column, use: c.method === "order" ? "order" : "filter" });
      } else if (WRITES.has(c.method)) {
        problem(
          c.at,
          `.${c.method}() on ${table}: writes as the signed-in person aren't modelled by this test`,
        );
      } else if (!NO_COLUMNS.has(c.method)) {
        problem(c.at, `.${c.method}() on ${table} isn't modelled: extend lib/grants/reads.ts`);
      }
    }
    reads.push(read);
  };

  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === "from" || node.expression.name.text === "rpc")
    )
      handle(node, node.expression);
    // A .schema() client kept for later: its .from() would be read as public.
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "schema"
    ) {
      const next = outermost(node).parent;
      if (
        !ts.isPropertyAccessExpression(next) ||
        !["from", "rpc"].includes(next.name.text) ||
        !ts.isCallExpression(next.parent)
      )
        problem(node.expression.name, "a .schema() client not followed by .from() or .rpc()");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { reads, problems };
}
