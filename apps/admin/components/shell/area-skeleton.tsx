import { Skeleton, type SkeletonPart } from "@autoverse/ui";
import { AREA_LABELS, type StaffArea } from "../../lib/auth/roles";
import { shellCopy } from "../../lib/copy";
import { SHAPES } from "../../lib/shell/shapes";

/**
 * A page while it loads, in its own shape: what a menu press shows at once, what loading.tsx shows until the
 * server has answered, and what the page's own parts show until their reads have. One shape, so nothing
 * moves between the three.
 */
export function AreaSkeleton({
  area,
  label = shellCopy.loading(AREA_LABELS[area]),
  parts = SHAPES[area],
}: {
  area: StaffArea;
  label?: string;
  parts?: readonly SkeletonPart[];
}) {
  return <Skeleton label={label} parts={parts} />;
}
