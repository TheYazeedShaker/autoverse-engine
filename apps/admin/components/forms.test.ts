import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A plain <form> sends its fields in the address when it is used before its script has loaded. So
// every <form> in the admin says method="post", and one that its script sends also waits for it
// (use-page-ready.ts). Not a server action as the form's own action: sent without its script, Next
// refuses it (set-password-form.tsx). A filter that belongs in the address uses Next's <Form>. e2e/before-script.spec.ts tries them.

const ADMIN = fileURLToPath(new URL("../", import.meta.url));

const forms = ["app", "components"].flatMap((dir) =>
  readdirSync(path.join(ADMIN, dir), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .flatMap((file) => {
      const source = readFileSync(path.join(ADMIN, dir, file), "utf8");
      // The tag and its attributes: up to the line that closes it.
      return [...source.matchAll(/<form\b[\s\S]*?[^=]>/g)].map(
        (m) => [`${dir}/${file}`, m[0]] as const,
      );
    }),
);

describe("every form in the admin", () => {
  it("is found", () => expect(forms.length).toBeGreaterThanOrEqual(8));

  it.each(forms)("%s never sends its fields in the address", (_file, tag) => {
    expect(tag).toMatch(/\bmethod="post"/);
  });
});
