export const MIGRATIONS_DIR: string;
export interface Grants {
  role: string;
  /** May the role select this column of the table ("*": every column, which needs the table-level grant)? */
  canSelect(table: string, column: string): boolean;
  /** May the role execute this function (any signature granted by name)? */
  canExecute(fn: string): boolean;
  /** "all" (a table-level grant) or the columns granted by name. */
  selectable(table: string): "all" | string[];
}
/** Each dollar-quoted body's text is pushed to `bodies`, when given. */
export function stripSql(sql: string, bodies?: string[]): string;
export function parseGrants(migrations: { file: string; sql: string }[], role?: string): Grants;
export function readGrants(options?: { role?: string; dir?: string }): Grants;
