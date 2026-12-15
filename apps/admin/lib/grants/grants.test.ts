import { describe, expect, it } from "vitest";
import { parseGrants, readGrants, stripSql } from "../../e2e/fake-stack/grants.mjs";

// The migrations' by-name grants, as grants.mjs reads them: the model behind the read contract test
// and the fake stack's refusals.

const one = (sql: string, role?: string) => parseGrants([{ file: "m.sql", sql }], role);

describe("the grants parser", () => {
  it("reads a column grant and a table grant", () => {
    const g = one(`
      grant select (id, display_name) on public.profiles to authenticated;
      grant select on table public.consent_texts to anon, authenticated;
    `);
    expect(g.canSelect("public.profiles", "id")).toBe(true);
    expect(g.canSelect("profiles", "display_name")).toBe(true);
    expect(g.canSelect("public.profiles", "created_at")).toBe(false);
    expect(g.canSelect("public.profiles", "*")).toBe(false);
    expect(g.canSelect("public.consent_texts", "anything")).toBe(true);
    expect(g.canSelect("public.consent_texts", "*")).toBe(true);
    expect(g.selectable("public.profiles")).toEqual(["display_name", "id"]);
    expect(g.selectable("public.consent_texts")).toBe("all");
  });

  it("reads a grant over several lines, and quoted names", () => {
    const g = one(`grant
      select ("id", platform_role)
      on "public"."profiles"
      to "authenticated";`);
    expect(g.canSelect("public.profiles", "platform_role")).toBe(true);
  });

  it("counts only grants to the role by name: not PUBLIC, not anon, not another role", () => {
    const g = one(`
      grant select on public.a to public;
      grant select on public.b to anon;
      grant select on public.c to service_role;
    `);
    for (const t of ["public.a", "public.b", "public.c"]) expect(g.canSelect(t, "x")).toBe(false);
    expect(one("grant select on public.b to anon;", "anon").canSelect("public.b", "x")).toBe(true);
  });

  it("a later REVOKE takes away what an earlier GRANT gave", () => {
    const g = parseGrants([
      { file: "1.sql", sql: "grant select on public.t to authenticated;" },
      { file: "2.sql", sql: "revoke select on public.t from anon, authenticated;" },
    ]);
    expect(g.canSelect("public.t", "x")).toBe(false);
  });

  it("a table-level REVOKE takes the column grants with it; a column REVOKE leaves the table grant", () => {
    const g = one(`
      grant select (a, b) on public.t to authenticated;
      revoke select on public.t from authenticated;
      grant select on public.u to authenticated;
      revoke select (a) on public.u from authenticated;
      grant select (a, b) on public.v to authenticated;
      revoke select (a) on public.v from authenticated;
    `);
    expect(g.canSelect("public.t", "a")).toBe(false);
    expect(g.canSelect("public.u", "a")).toBe(true);
    expect(g.canSelect("public.v", "a")).toBe(false);
    expect(g.canSelect("public.v", "b")).toBe(true);
  });

  it("REVOKE ALL and a schema-wide REVOKE take everything", () => {
    const g = one(`
      grant select on public.t to authenticated;
      grant select (a) on public.u to authenticated;
      revoke all on public.t from authenticated;
      revoke all on all tables in schema public from authenticated;
    `);
    expect(g.canSelect("public.t", "x")).toBe(false);
    expect(g.canSelect("public.u", "a")).toBe(false);
  });

  it("a schema-wide GRANT can't be checked by name, so it fails loudly", () => {
    expect(() => one("grant select on all tables in schema public to authenticated;")).toThrow(
      /schema-wide grant/,
    );
  });

  it("ignores grants inside dollar quotes, comments and strings", () => {
    const g = one(`
      -- grant select on public.a to authenticated;
      /* grant select on public.b to authenticated; */
      do $$ begin execute 'grant select on public.c to authenticated'; end $$;
      create function f() returns void language sql as $fn$ grant select on public.d to authenticated $fn$;
      select 'grant select on public.e to authenticated;';
    `);
    for (const t of ["a", "b", "c", "d", "e"]) expect(g.canSelect(`public.${t}`, "x")).toBe(false);
  });

  it("reads EXECUTE on functions, by name, over several signatures", () => {
    const g = one(`
      grant execute on function public.staff_role_for(text, text), app_auth.staff_role() to authenticated;
      grant execute on function public.gone(int) to authenticated;
      revoke execute on function public.gone(int) from authenticated;
      revoke execute on function public.other(text) from public;
    `);
    expect(g.canExecute("public.staff_role_for")).toBe(true);
    expect(g.canExecute("staff_role_for")).toBe(true);
    expect(g.canExecute("app_auth.staff_role")).toBe(true);
    expect(g.canExecute("public.gone")).toBe(false);
    expect(g.canExecute("public.other")).toBe(false);
  });

  it("reads several tables in one GRANT, GRANT ALL and ALL PRIVILEGES on columns", () => {
    const g = one(`
      grant select on public.a, public.b to authenticated;
      grant all on public.c to authenticated;
      grant all privileges (x) on public.d to authenticated;
    `);
    expect(g.canSelect("public.a", "x")).toBe(true);
    expect(g.canSelect("public.b", "x")).toBe(true);
    expect(g.canSelect("public.c", "*")).toBe(true);
    expect(g.canSelect("public.d", "x")).toBe(true);
    expect(g.canSelect("public.d", "y")).toBe(false);
  });

  it("REVOKE GRANT OPTION FOR leaves the privilege itself", () => {
    const g = one(`
      grant select on public.t to authenticated with grant option;
      revoke grant option for select on public.t from authenticated;
    `);
    expect(g.canSelect("public.t", "x")).toBe(true);
  });

  it("a DROP takes the grants away: a re-created table or function starts with none", () => {
    const g = one(`
      grant select on public.t to authenticated;
      grant select (a) on public.v to authenticated;
      grant execute on function public.f(int) to authenticated;
      drop table public.t;
      create table public.t (id int);
      drop view if exists public.v cascade;
      drop function public.f(int);
      create function public.f(text) returns int language sql as $$ select 1 $$;
    `);
    expect(g.canSelect("public.t", "id")).toBe(false);
    expect(g.canSelect("public.v", "a")).toBe(false);
    expect(g.canExecute("public.f")).toBe(false);
    const schema = one(`
      grant select on s.t to authenticated;
      grant execute on function s.f() to authenticated;
      drop schema s cascade;
    `);
    expect(schema.canSelect("s.t", "x")).toBe(false);
    expect(schema.canExecute("s.f")).toBe(false);
  });

  it("DROP COLUMN takes that column's grants; RENAME and SET SCHEMA move them", () => {
    const g = one(`
      grant select (a, b) on public.t to authenticated;
      alter table public.t drop column a, drop constraint t_check, add column c int;
      grant select (old) on public.u to authenticated;
      alter table public.u rename column old to fresh;
      grant select on public.v to authenticated;
      alter table public.v rename to w;
      grant select on public.x to authenticated;
      alter table public.x set schema other;
      grant execute on function public.f(int) to authenticated;
      alter function public.f(int) rename to g;
    `);
    expect(g.canSelect("public.t", "a")).toBe(false);
    expect(g.canSelect("public.t", "b")).toBe(true);
    expect(g.canSelect("public.u", "old")).toBe(false);
    expect(g.canSelect("public.u", "fresh")).toBe(true);
    expect(g.canSelect("public.v", "x")).toBe(false);
    expect(g.canSelect("public.w", "x")).toBe(true);
    expect(g.canSelect("public.x", "y")).toBe(false);
    expect(g.canSelect("other.x", "y")).toBe(true);
    expect(g.canExecute("public.f")).toBe(false);
    expect(g.canExecute("public.g")).toBe(true);
  });

  it("a REVOKE inside a DO block or function body takes the grant away; one in dynamic SQL fails loudly", () => {
    const g = one(`
      grant select on public.t to authenticated;
      grant select on public.u to authenticated;
      do $$ begin if true then revoke select on public.t from authenticated; end if; end $$;
      do $a$ begin perform 1; execute $b$ select 1 $b$; end $a$;
    `);
    expect(g.canSelect("public.t", "x")).toBe(false);
    expect(g.canSelect("public.u", "x")).toBe(true);
    expect(() =>
      one(`do $$ begin execute 'revoke select on public.t from authenticated'; end $$;`),
    ).toThrow(/REVOKE in dynamic SQL/);
    expect(() =>
      one(
        `do $$ declare t text := 'x'; begin execute 'revoke all on ' || quote_ident(t) || ' from authenticated'; end $$;`,
      ),
    ).toThrow(/REVOKE in dynamic SQL/);
    // A dynamic REVOKE of write privileges only is read as taken from every table: reads stay.
    const writes = one(`
      grant select on public.t to authenticated;
      grant select (a) on public.u to authenticated;
      do $$ declare r record; begin for r in select 1 loop
        execute pg_catalog.format('revoke insert, update, delete, truncate on table %I.%I from public, anon, authenticated', 'public', 't');
        execute pg_catalog.format('revoke truncate on table %s from %I cascade', 'public.u', 'x');
      end loop; end $$;
    `);
    expect(writes.canSelect("public.t", "x")).toBe(true);
    expect(writes.canSelect("public.u", "a")).toBe(true);
    expect(() =>
      one(`do $$ begin execute 'revoke select, insert on public.t from authenticated'; end $$;`),
    ).toThrow(/REVOKE in dynamic SQL/);
    // A DROP in a DO block takes the grant away too; a space before a signature is read.
    const dropped = one(`
      grant select on public.v to authenticated;
      grant execute on function public.f(int) to authenticated;
      do $$ begin drop view public.v; end $$;
      alter function public.f (int) rename to g;
    `);
    expect(dropped.canSelect("public.v", "x")).toBe(false);
    expect(dropped.canExecute("public.g")).toBe(true);
    // A column name or a message word is not a REVOKE.
    expect(() =>
      one(`do $$ begin raise notice 'revoked: %', 1; perform revoked_at from t; end $$;`),
    ).not.toThrow();
  });

  it("stripSql keeps top-level statements and drops bodies", () => {
    expect(stripSql("a; $x$ b; $x$ c; 'd;' e -- f;\n g")).toBe("a;  $body$  c; '' e \n g");
  });

  it("stripSql reads an E'' string's backslash escapes", () => {
    const g = one(`
      select E'it\\'s; grant select on public.a to authenticated;';
      revoke select on public.b from authenticated;
      grant select on public.c to authenticated;
    `);
    expect(g.canSelect("public.a", "x")).toBe(false);
    expect(g.canSelect("public.c", "x")).toBe(true);
  });

  it("reads the repository's migrations", () => {
    const g = readGrants();
    expect(g.canSelect("public.profiles", "platform_role")).toBe(true);
    expect(g.canSelect("public.profiles", "created_at")).toBe(false);
    expect(g.canSelect("public.brand_markets", "market_code")).toBe(true);
    expect(g.canSelect("public.brand_markets", "live")).toBe(false);
    expect(g.canExecute("public.staff_role_for")).toBe(true);
    // anon holds neither table, by name.
    const anon = readGrants({ role: "anon" });
    expect(anon.canSelect("public.profiles", "id")).toBe(false);
    expect(anon.canSelect("public.brand_markets", "market_code")).toBe(false);
  });
});
