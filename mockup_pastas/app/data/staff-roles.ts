export const STAFF_ROLES = ["Ventas", "Producción", "Compras", "Mantenimiento"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: unknown): role is StaffRole {
  return STAFF_ROLES.some(candidate => candidate === role);
}

export const STAFF_MODULES: Record<StaffRole, string> = {
  Ventas: "/ventas",
  Producción: "/produccion",
  Compras: "/compras",
  Mantenimiento: "/mantenimiento",
};
