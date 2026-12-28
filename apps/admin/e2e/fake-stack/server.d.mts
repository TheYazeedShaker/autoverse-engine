export interface FakeStack {
  state: {
    url: string;
    flagOn: boolean;
    log: { method: string; path: string }[];
    audit: { actor_id: string; action: string; entity_id: string; after: unknown }[];
    functionLog: Record<string, unknown>[];
    mailbox: { email: string; type: string; link: string }[];
  };
  mintToken(claims: Record<string, unknown>, ttl?: number): string;
  listen(port?: number): Promise<string>;
  close(): Promise<void>;
}
export function createFakeStack(): FakeStack;
