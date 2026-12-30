"use client";

import { useSearchParams } from "next/navigation";
import type { ShellEntry } from "../../lib/areas";
import { shapeOf } from "../../lib/shell/shapes";
import { AreaSkeleton } from "./area-skeleton";

/** What an area's loading.tsx shows: its page's shape, or one record's when the address names one. */
export function AreaLoading({ area }: { area: ShellEntry["id"] }) {
  return <AreaSkeleton area={area} parts={shapeOf(area, useSearchParams())} />;
}
