import "server-only";
import dns from "node:dns";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

// "Check now": does each address answer? The server asks for a page somebody typed, so it must never be led to
// a machine only the server can reach. Therefore:
//   - https on the usual port, to a website's name: never a number, a user or a port;
//   - the name's addresses are looked up here, all of them must be public, and the connection goes to one of
//     exactly those, so a name can't change its answer in between;
//   - a redirect is followed at most three times, each one under the same rules;
//   - nothing is sent but the request, and what comes back is thrown away: only the status is read.

const DEADLINE_MS = 6_000;
const HOPS = 3;
const AT_ONCE = 6;
/** The same rule as the database's and admin-mutate's. */
const WEBSITE = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#]\S*)?$/i;

const closed = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  closed.addSubnet(net, bits, "ipv4");
// Of version 6 only the public range is open, without the parts of it that wrap a version 4 address.
const open6 = new BlockList();
open6.addSubnet("2000::", 3, "ipv6");
const wrapped6 = new BlockList();
wrapped6.addSubnet("2001::", 32, "ipv6");
wrapped6.addSubnet("2001:db8::", 32, "ipv6");
wrapped6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !closed.check(address, "ipv4");
    case 6:
      return open6.check(address, "ipv6") && !wrapped6.check(address, "ipv6");
    default:
      return false;
  }
}

/** Node's own lookup, refused whole when any of the name's addresses isn't public. */
export const publicLookup: LookupFunction = (host, options, callback) => {
  dns.lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    const [first] = addresses;
    if (!first || !addresses.every((a) => isPublicAddress(a.address)))
      return callback(new Error("not a public address"), "", 0);
    if (options.all) callback(null, addresses);
    else callback(null, first.address, first.family);
  });
};

export interface Reply {
  status: number;
  location: string | null;
}
export type Ask = (url: URL, signal: AbortSignal) => Promise<Reply>;

const ask: Ask = (url, signal) =>
  new Promise((resolve, reject) => {
    const request = https.request(
      url,
      {
        method: "GET",
        lookup: publicLookup,
        // A connection of its own: a kept one could have been opened to somewhere else.
        agent: false,
        signal,
        headers: { "user-agent": "link-check", accept: "text/html,*/*" },
      },
      (response) => {
        resolve({ status: response.statusCode ?? 0, location: response.headers.location ?? null });
        response.destroy();
      },
    );
    request.on("error", reject);
    request.end();
  });

/** Whether the address answers as it should. A page that asks for a password answers 401, and works. */
export async function answers(
  address: string,
  access: "open" | "password" | "sign_in",
  send: Ask = ask,
): Promise<boolean> {
  const signal = AbortSignal.timeout(DEADLINE_MS);
  try {
    let url = address;
    for (let hop = 0; hop <= HOPS; hop++) {
      if (!WEBSITE.test(url)) return false;
      const reply = await send(new URL(url), signal);
      if (reply.status >= 300 && reply.status < 400 && reply.location) {
        url = new URL(reply.location, url).href;
        continue;
      }
      return (
        (reply.status >= 200 && reply.status < 400) ||
        (access !== "open" && (reply.status === 401 || reply.status === 403))
      );
    }
    return false;
  } catch {
    return false;
  }
}

/** Every link once, a few at a time. */
export async function checkAll<T extends { url: string; access: "open" | "password" | "sign_in" }>(
  links: readonly T[],
  send?: Ask,
): Promise<{ link: T; ok: boolean }[]> {
  const results: { link: T; ok: boolean }[] = [];
  const left = [...links];
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, left.length) }, async () => {
      for (let link = left.shift(); link; link = left.shift())
        results.push({ link, ok: await answers(link.url, link.access, send) });
    }),
  );
  return results;
}
