import { cn } from "../../cn";

// Skeleton — an admin page while it loads, in the shape it is about to have: grey blocks where its figures,
// lists and tables will be, in the same grid, gaps and heights, so nothing jumps when they come. The page
// says which parts it has, in order. A screen reader hears one sentence and none of the blocks. The blocks
// breathe slowly; with reduced motion they are still.

export type SkeletonPart =
  /** A line of words. */
  | "line"
  /** A row of tabs or filters. */
  | "bar"
  /** Four KPI cards. */
  | "figures"
  /** A panel with short rows. */
  | "panel"
  /** Two panels side by side. */
  | "panels"
  /** Cards with a picture. */
  | "cards"
  | "table";

export interface SkeletonProps {
  /** What is loading, for a screen reader: "Loading the clients…". */
  label: string;
  parts: readonly SkeletonPart[];
  className?: string;
}

const PANEL = "border-admin-line bg-admin-panel rounded-lg border";
const BLOCK = "bg-admin-well block rounded-sm";
const times = (n: number) => Array.from({ length: n }, (_, i) => i);

export function Skeleton({ label, parts, className }: SkeletonProps) {
  return (
    <div role="status" className={cn("flex min-w-0 flex-col gap-4", className)}>
      <span className="sr-only">{label}</span>
      <div
        aria-hidden="true"
        className="flex min-w-0 animate-pulse flex-col gap-4 motion-reduce:animate-none"
      >
        {parts.map((part, i) => (
          <Part key={i} part={part} />
        ))}
      </div>
    </div>
  );
}

function Part({ part }: { part: SkeletonPart }) {
  switch (part) {
    case "line":
      return <span className={cn(BLOCK, "h-4 w-64 max-w-full")} />;
    case "bar":
      return (
        <div className="border-admin-line flex h-11 items-center gap-6 border-b">
          {times(3).map((i) => (
            <span key={i} className={cn(BLOCK, "h-4 w-20")} />
          ))}
        </div>
      );
    case "figures":
      return (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {times(4).map((i) => (
            <div key={i} className={cn(PANEL, "flex h-24 flex-col justify-between px-4 py-3")}>
              <span className={cn(BLOCK, "h-3 w-2/3")} />
              <span className={cn(BLOCK, "h-6 w-1/3")} />
              <span className={cn(BLOCK, "h-3 w-1/2")} />
            </div>
          ))}
        </div>
      );
    case "panel":
      return <Rows rows={4} />;
    case "panels":
      return (
        <div className="grid gap-3 lg:grid-cols-2">
          <Rows rows={5} />
          <Rows rows={5} />
        </div>
      );
    case "cards":
      return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {times(8).map((i) => (
            <div key={i} className={cn(PANEL, "flex flex-col gap-3 p-4")}>
              <span className={cn(BLOCK, "aspect-video w-full")} />
              <span className={cn(BLOCK, "h-4 w-2/3")} />
              <span className={cn(BLOCK, "h-3 w-1/2")} />
            </div>
          ))}
        </div>
      );
    case "table":
      return <Rows rows={8} wide />;
  }
}

function Rows({ rows, wide = false }: { rows: number; wide?: boolean }) {
  return (
    <div className={cn(PANEL, "overflow-hidden")}>
      <div className="border-admin-line flex h-11 items-center border-b px-4">
        <span className={cn(BLOCK, "h-4 w-32")} />
      </div>
      {times(rows).map((i) => (
        <div
          key={i}
          className="border-admin-line flex h-12 items-center justify-between gap-6 border-b px-4 last:border-b-0"
        >
          <span className={cn(BLOCK, "h-4 w-2/5")} />
          {wide ? <span className={cn(BLOCK, "h-4 w-1/6 max-md:hidden")} /> : null}
          {wide ? <span className={cn(BLOCK, "h-4 w-1/6 max-md:hidden")} /> : null}
          <span className={cn(BLOCK, "h-4 w-1/12")} />
        </div>
      ))}
    </div>
  );
}
