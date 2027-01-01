type Answer = { status: number; body: unknown };
export function brochurePublishFake(from: {
  state: { brochurePages?: string };
  access: (claims: unknown, area: string, action: string) => boolean;
  canExecute: (claims: unknown, fn: string) => boolean;
  roleOf: (claims: unknown) => string;
  secret: string;
  site: () => string;
}): {
  reset(): void;
  setServer(
    next: "published" | "not_moved" | "off" | "no_answer" | "no_draft" | "not_whole" | "drop",
  ): void;
  touch(): void;
  handles(name: string): boolean;
  rpc(name: string, claims: unknown, args: Record<string, unknown>): Answer;
  rows<T>(rows: T[]): T[];
  isServerCall(path: string): boolean;
  server(path: string, authorization: string, body: Record<string, unknown>): Answer | null;
};
