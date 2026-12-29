// @ts-check
// The data files from a folder: the command line, and the tests.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Every .json under a folder, by its path in it. @param {string} dir @returns {Map<string, string>} */
export function readFolder(dir) {
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile() && f.name.endsWith(".json"))
      .map((f) => {
        const path = join(f.parentPath, f.name);
        return [relative(dir, path).split(sep).join("/"), readFileSync(path, "utf8")];
      }),
  );
}
