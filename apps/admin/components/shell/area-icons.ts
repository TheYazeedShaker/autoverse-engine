import {
  BookOpen,
  Building2,
  ChartColumn,
  ClipboardList,
  Globe,
  History,
  KeyRound,
  Layers,
  LayoutGrid,
  Shield,
  SlidersHorizontal,
  Tag,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { StaffArea } from "../../lib/auth/roles";

// One glyph per area for the sidebar. Decorative: the area's name is always in the link.
export const AREA_ICONS: Record<StaffArea, LucideIcon> = {
  overview: LayoutGrid,
  catalogue: Layers,
  brochures: BookOpen,
  distribution: Globe,
  protection: Shield,
  leads: UserRound,
  analytics: ChartColumn,
  clients: Building2,
  plans: ClipboardList,
  prices: Tag,
  finance: Wallet,
  changes: History,
  system: SlidersHorizontal,
  staff: Users,
  access: KeyRound,
};
