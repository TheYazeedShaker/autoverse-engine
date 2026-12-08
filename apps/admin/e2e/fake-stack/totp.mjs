// RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as authenticator apps and Supabase Auth use it. The fake
// verifies codes with it, and the tests compute codes from fixture secrets with it.
import { createHash, createHmac, randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of text.replace(/=+$/, "").toUpperCase()) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("not base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret, at = Date.now(), step = 30) {
  const counter = Math.floor(at / 1000 / step);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, "0");
}

/** Accepts the current step and one either side, as Supabase Auth does. */
export function verifyTotp(secret, code, at = Date.now()) {
  return [-30_000, 0, 30_000].some((skew) => totp(secret, at + skew) === code);
}

/** A fixture account's TOTP secret: fixed per email, so tests can compute its codes. */
export function fixtureSecret(email) {
  return base32Encode(
    createHash("sha256").update(`fixture-totp:${email}`).digest().subarray(0, 20),
  );
}

export function randomSecret() {
  return base32Encode(randomBytes(20));
}
