import { Button } from "@autoverse/ui";
import { leadsCopy } from "./copy";

/** Why something isn't here, and a way to read it again when that may help. */
export function Problem({ words, retry }: { words: string; retry: string | null }) {
  return (
    <div
      role="alert"
      className="admin-card border-admin-line text-dense flex flex-wrap items-center gap-3 rounded-lg border px-4 py-4"
    >
      <p className="text-admin-error me-auto">{words}</p>
      {retry ? (
        <Button asChild variant="secondary" className="min-h-11">
          {/* A plain link: a full load, so the read really runs again. */}
          <a href={retry}>{leadsCopy.retry}</a>
        </Button>
      ) : null}
    </div>
  );
}
