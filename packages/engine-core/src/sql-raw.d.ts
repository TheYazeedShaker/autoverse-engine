// Vite (and so Vitest) imports a file's text with the `?raw` suffix. Used by the contract tests to
// read a migration without Node's fs types.
declare module "*.sql?raw" {
  const text: string;
  export default text;
}
