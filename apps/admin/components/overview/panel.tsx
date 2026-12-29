import type { ReactNode } from "react";

/** One of the Overview's panels: its title, something beside it, and rows to the edges. */
export function Panel({
  id,
  title,
  beside,
  children,
}: {
  id: string;
  title: string;
  beside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="admin-card border-admin-line text-dense min-w-0 overflow-hidden rounded-lg border"
    >
      <div className="border-admin-line flex min-h-11 items-center gap-2 border-b px-4">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {beside}
      </div>
      {children}
    </section>
  );
}

export const PanelLine = ({ failed, children }: { failed?: boolean; children: ReactNode }) => (
  <p
    role={failed ? "status" : undefined}
    className={`px-4 py-3 ${failed ? "text-admin-error" : "text-admin-ink-muted"}`}
  >
    {children}
  </p>
);
