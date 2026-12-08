export interface FakeStack {
  state: { url: string; flagOn: boolean; log: { method: string; path: string }[] };
  mintToken(claims: Record<string, unknown>, ttl?: number): string;
  listen(port?: number): Promise<string>;
  close(): Promise<void>;
}
export function createFakeStack(): FakeStack;
