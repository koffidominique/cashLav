export const ROLE_ALIASES = {
  SUPERADMIN: "SUPERADMIN",
  OWNER: "OWNER",
  TENANT_ADMIN: "OWNER",
  MANAGER: "MANAGER",
  STATION_MANAGER: "MANAGER",
  CASHIER: "CASHIER",
} as const;

export type CanonicalRole = "SUPERADMIN" | "OWNER" | "MANAGER" | "CASHIER";
export type LegacyRole = keyof typeof ROLE_ALIASES;

export const PERMISSIONS = [
  "dashboard.view",
  "workspace.view",
  "tickets.view",
  "tickets.create",
  "tickets.update",
  "tickets.cancel",
  "customers.view",
  "customers.create",
  "customers.update",
  "vehicles.view",
  "vehicles.manage",
  "services.view",
  "services.manage",
  "cash.view",
  "cash.open",
  "cash.collect",
  "cash.refund",
  "cash.expense.create",
  "cash.close",
  "inventory.view",
  "inventory.create",
  "inventory.update",
  "inventory.restock",
  "inventory.consume",
  "inventory.delete",
  "washers.view",
  "washers.manage",
  "planning.view",
  "planning.manage",
  "planning.leaves",
  "analytics.view",
  "members.view",
  "members.manage",
  "members.invite",
  "permissions.view",
  "permissions.manage",
  "settings.view",
  "settings.manage",
  "settings.stations",
  "settings.bays",
  "settings.tariffs",
  "settings.company",
  "settings.sms",
  "orders.view",
  "orders.create",
  "orders.update",
  "catalog.view",
  "catalog.manage",
  "subscriptions.view",
  "subscriptions.manage",
  "subscription.view",
  "subscription.manage",
  "support.view",
  "support.create",
  "support.manage",
  "admin.view",
  "admin.tenants",
  "demo.reset",
  "superadmin.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export interface ActorMembership {
  userId: string;
  tenantId: string | null;
  stationIds: readonly string[];
  role: CanonicalRole;
  active: boolean;
  permissions: readonly string[];
}

export interface ResourceScope {
  tenantId: string;
  stationId?: string;
}

export interface AuthorizationDecision {
  allowed: boolean;
  reason:
    | "ALLOW"
    | "INACTIVE"
    | "UNKNOWN_ROLE"
    | "TENANT_MISMATCH"
    | "STATION_MISMATCH"
    | "PERMISSION_DENIED";
}

export function canonicalRole(role: string): CanonicalRole | null {
  const normalized = role.trim().toUpperCase() as LegacyRole;
  return Object.hasOwn(ROLE_ALIASES, normalized)
    ? ROLE_ALIASES[normalized]
    : null;
}

/**
 * Evaluates only caller-provided authoritative membership data. Callers must
 * load active membership/permissions from PostgreSQL for each request; JWT
 * claims and client-supplied roles are not acceptable inputs here.
 */
export function authorize(
  actor: ActorMembership,
  permission: string,
  scope: ResourceScope,
): AuthorizationDecision {
  if (!actor.active) return { allowed: false, reason: "INACTIVE" };
  if (!["SUPERADMIN", "OWNER", "MANAGER", "CASHIER"].includes(actor.role)) {
    return { allowed: false, reason: "UNKNOWN_ROLE" };
  }
  if (
    actor.role !== "SUPERADMIN" &&
    (!actor.tenantId || actor.tenantId !== scope.tenantId)
  ) {
    return { allowed: false, reason: "TENANT_MISMATCH" };
  }
  if (
    actor.role !== "SUPERADMIN" &&
    actor.role !== "OWNER" &&
    !scope.stationId
  ) {
    return { allowed: false, reason: "STATION_MISMATCH" };
  }
  if (
    actor.role !== "SUPERADMIN" &&
    actor.role !== "OWNER" &&
    (!scope.stationId || !actor.stationIds.includes(scope.stationId))
  ) {
    return { allowed: false, reason: "STATION_MISMATCH" };
  }
  if (
    actor.role === "OWNER" &&
    scope.stationId &&
    actor.stationIds.length > 0 &&
    !actor.stationIds.includes(scope.stationId)
  ) {
    return { allowed: false, reason: "STATION_MISMATCH" };
  }
  if (
    actor.role === "SUPERADMIN" &&
    actor.permissions.includes("superadmin.manage")
  ) {
    return { allowed: true, reason: "ALLOW" };
  }
  if (!actor.permissions.includes(permission))
    return { allowed: false, reason: "PERMISSION_DENIED" };
  return { allowed: true, reason: "ALLOW" };
}

export interface PermissionChangeTarget {
  userId: string;
  tenantId: string;
  role: CanonicalRole;
  stationIds: readonly string[];
  active: boolean;
}

/** A manager can never edit grants; owners are confined to their own tenant. */
export function mayManagePermissions(
  actor: ActorMembership,
  target: PermissionChangeTarget,
  nextPermissions: readonly string[],
): boolean {
  if (
    !actor.active ||
    actor.role !== "OWNER" ||
    actor.userId === target.userId ||
    !target.active
  )
    return false;
  if (!actor.tenantId || actor.tenantId !== target.tenantId) return false;
  if (target.role === "OWNER" || target.role === "SUPERADMIN") return false;
  if (
    nextPermissions.some(
      (permission) =>
        permission === "superadmin.manage" ||
        !PERMISSIONS.includes(permission as Permission),
    )
  )
    return false;
  return target.stationIds.every((stationId) =>
    actor.stationIds.includes(stationId),
  );
}
