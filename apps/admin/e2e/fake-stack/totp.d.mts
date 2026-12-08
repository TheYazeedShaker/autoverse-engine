export function totp(secret: string, at?: number, step?: number): string;
export function verifyTotp(secret: string, code: string, at?: number): boolean;
export function fixtureSecret(email: string): string;
export function randomSecret(): string;
export function base32Encode(bytes: Uint8Array): string;
export function base32Decode(text: string): Buffer;
