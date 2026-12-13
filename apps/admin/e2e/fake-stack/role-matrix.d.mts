export interface RoleMatrix {
  roles: string[];
  areas: string[];
  areaOrder: string[];
  /** app_auth.staff_areas.label, by area. */
  areaLabels: Record<string, string>;
  enumRoles: string[];
  labels: Record<string, string>;
  access: Record<string, Record<string, "rw" | "r" | "none">>;
}
export const A2_MIGRATION: string;
export function readRoleMatrix(file?: string): RoleMatrix;
export function mayAccess(matrix: RoleMatrix, role: string, area: string, want: "r" | "w"): boolean;
