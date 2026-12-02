// The scan every generated baseline passes before it can be committed (ADR 0008, ADR 0027): no
// secret, no infrastructure identifier and no real name. Findings carry a category and a line
// number only, never the matched text, so the scan's own output is safe to show anywhere.

const SECRETS = [
  ["jwt", /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["aws access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["api token", /\b(sk_(live|test)_|ghp_|gho_|github_pat_|xox[abpr]-|glpat-)[A-Za-z0-9_-]{8,}/],
  ["connection string", /\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis):\/\//i],
  ["password assignment", /\b(password|passwd|pwd)\s*=\s*'[^']+'/i],
  ["long hex string", /\b[0-9a-f]{32,}\b/i],
  ["long base64 string", /['"][A-Za-z0-9+/]{40,}={0,2}['"]/],
];

const IDENTIFIERS = [
  ["url", /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/i],
  ["email address", /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/],
  [
    "host name",
    /\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|io|co|ae|eg|sa|app|dev|ai|cloud|tech|xyz|me)\b/i,
  ],
  ["project ref", /(^|[^a-z_])[a-z]{20}([^a-z_]|$)/],
  ["cloud resource", /\b(arn:aws:|s3:\/\/|gs:\/\/|[a-z0-9-]+\.s3\.[a-z0-9-]+\.amazonaws)/i],
  ["ip address", /\b(\d{1,3}\.){3}\d{1,3}\b/],
  ["bucket-like name", /\b[a-z0-9]+(-[a-z0-9]+)*-(logs|bucket|backups?|cdn|uploads)\b/],
];

/**
 * @param {string} text
 * @param {{ names?: string[], ignoreLine?: (line: string) => boolean }} [opts]
 * @returns {{ category: string, line: number }[]}
 */
export function scan(text, opts = {}) {
  const names = (opts.names ?? []).map((n) => n.trim()).filter(Boolean);
  const nameRes = names.map(
    (n) =>
      new RegExp(
        `(^|[^A-Za-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`,
        "i",
      ),
  );
  const findings = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (opts.ignoreLine?.(line)) return;
    for (const [category, re] of [...SECRETS, ...IDENTIFIERS]) {
      if (re.test(line)) findings.push({ category, line: i + 1 });
    }
    if (nameRes.some((re) => re.test(line))) findings.push({ category: "real name", line: i + 1 });
  });
  return findings;
}

/** The migration's provenance line carries the dump's hash on purpose. */
export const ignoreProvenance = (line) => /^-- \(dump sha256 [0-9a-f]{64}\)/.test(line);
