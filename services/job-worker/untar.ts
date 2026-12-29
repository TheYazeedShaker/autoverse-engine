// The text files of a .tar.gz, in memory: only what `keep` names, and never more than `maxBytes`
// unpacked. Paths lose their first folder, which GitHub names after the commit. Nothing is written to
// disk, and links are not followed.
const BLOCK = 512;

export async function untar(
  gz: Uint8Array,
  { keep, maxBytes }: { keep: (path: string) => boolean; maxBytes: number },
): Promise<Map<string, string>> {
  const stream = new Blob([gz as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  const tar = await collect(stream, maxBytes);
  const files = new Map<string, string>();
  const text = (from: number, length: number) =>
    new TextDecoder().decode(tar.subarray(from, from + length)).replace(/\0.*$/s, "");

  /** A long name, from the extra header before its file. */
  let longName: string | null = null;
  for (let at = 0; at + BLOCK <= tar.length && tar[at] !== 0;) {
    const size = Number.parseInt(text(at + 124, 12).trim() || "0", 8);
    if (!Number.isSafeInteger(size) || size < 0 || at + BLOCK + size > tar.length)
      throw new Error("the archive is cut short");
    const type = String.fromCharCode(tar[at + 156] ?? 0);
    const body = at + BLOCK;
    if (type === "x") {
      longName = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text(body, size))?.[1] ?? null;
    } else {
      const prefix = text(at + 345, 155);
      const name = longName ?? (prefix ? `${prefix}/` : "") + text(at, 100);
      longName = null;
      const path = name.slice(name.indexOf("/") + 1);
      if ((type === "0" || type === "\0") && keep(path))
        files.set(path, new TextDecoder().decode(tar.subarray(body, body + size)));
    }
    at = body + Math.ceil(size / BLOCK) * BLOCK;
  }
  return files;
}

/** A stream's bytes, or an error past `max`. */
export async function collect(
  body: ReadableStream<Uint8Array> | null,
  max: number,
): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  if (body)
    for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > max) throw new Error(`a download is larger than ${max} bytes`);
      parts.push(part);
    }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
