import { z } from 'zod';
import { canonicalRole, type CanonicalRole, type Permission } from '../authorization/rbac.js';

const subjectSchema = z.string().uuid();

export interface ActiveMembership {
  tenantId: string;
  stationIds: string[];
  role: CanonicalRole;
  permissions: Permission[];
}

export interface MembershipResolver {
  listActiveMemberships(authSubject: string): Promise<ActiveMembership[]>;
}

interface SqlResult {
  rows: Record<string, unknown>[];
}

export interface SqlExecutor {
  query(text: string, values?: unknown[]): Promise<SqlResult>;
}

interface LegacyMembershipRow extends Record<string, unknown> {
  tenant_id: string;
  station_id: string | null;
  station_ids: string[] | null;
  legacy_role: string;
  current_role: string;
}

const knownPermissions = new Set<string>([
  'dashboard.view', 'tickets.view', 'tickets.create', 'tickets.update', 'tickets.cancel',
  'customers.view', 'customers.create', 'customers.update', 'vehicles.view', 'vehicles.manage',
  'services.view', 'services.manage', 'cash.view', 'cash.open', 'cash.collect', 'cash.refund',
  'cash.expense.create', 'cash.close', 'inventory.view', 'inventory.create', 'inventory.update',
  'washers.view', 'washers.manage', 'planning.view', 'planning.manage', 'analytics.view',
  'members.view', 'members.manage', 'permissions.view', 'permissions.manage', 'settings.view',
  'settings.manage', 'subscriptions.view', 'subscriptions.manage', 'superadmin.manage',
]);

/**
 * Reads the pre-existing ERP membership/RBAC records referenced throughout
 * the Go implementation. A missing/incompatible legacy table is an error and
 * must fail closed; do not fall back to JWT role claims or guessed defaults.
 */
export class PostgresMembershipRepository implements MembershipResolver {
  constructor(private readonly sql: SqlExecutor) {}

  async listActiveMemberships(authSubject: string): Promise<ActiveMembership[]> {
    const parsedSubject = subjectSchema.parse(authSubject);
    const { rows } = await this.sql.query(
      `SELECT em.tenant_id::text AS tenant_id,
              em.station_id::text AS station_id,
              COALESCE(em.station_ids, '{}'::uuid[])::text[] AS station_ids,
              em.role AS legacy_role,
              tm.role AS current_role
         FROM erp_memberships em
         JOIN tenant_members tm ON tm.user_id = em.user_id AND tm.tenant_id = em.tenant_id
         JOIN tenants t ON t.id = em.tenant_id
        WHERE em.user_id = $1::uuid
          AND tm.status = 'ACTIVE'
          AND t.status = 'ACTIVE'
        ORDER BY em.tenant_id`,
      [parsedSubject],
    );

    const memberships: ActiveMembership[] = [];
    for (const value of rows) {
      const row = value as LegacyMembershipRow;
      const role = canonicalRole(row.current_role) ?? canonicalRole(row.legacy_role);
      if (!role || role === 'SUPERADMIN') continue;
      const stationIds = await this.loadActiveStations(row, role);
      if (stationIds.length === 0) continue;
      const permissions = await this.loadPermissions(parsedSubject, row.tenant_id, row.current_role, row.legacy_role);
      memberships.push({ tenantId: row.tenant_id, stationIds, role, permissions });
    }
    return memberships;
  }

  private async loadActiveStations(row: LegacyMembershipRow, role: CanonicalRole): Promise<string[]> {
    const { rows } = await this.sql.query(
      `SELECT s.id::text AS station_id
         FROM stations s
        WHERE s.tenant_id = $1::uuid
          AND s.is_active = TRUE
          AND ($2::uuid IS NULL OR s.id = $2::uuid OR s.id = ANY($3::uuid[]))
        ORDER BY s.id`,
      [row.tenant_id, role === 'OWNER' && !row.station_id && (row.station_ids?.length ?? 0) === 0 ? null : row.station_id, row.station_ids ?? []],
    );
    return rows.flatMap((station) => typeof station.station_id === 'string' ? [station.station_id] : []);
  }

  private async loadPermissions(
    subject: string,
    tenantId: string,
    currentRole: string,
    legacyRole: string,
  ): Promise<Permission[]> {
    const { rows } = await this.sql.query(
      `SELECT p.slug
         FROM permissions p
         LEFT JOIN user_permission_overrides uo
           ON uo.permission_id = p.id
          AND uo.user_id = $1::uuid
          AND uo.tenant_id = $2::uuid
        WHERE COALESCE(
          uo.allowed,
          EXISTS (
            SELECT 1
              FROM erp_memberships em
              JOIN roles r ON r.tenant_id = em.tenant_id
              JOIN role_permissions rp ON rp.role_id = r.id
              JOIN permissions granted ON granted.id = rp.permission_id
             WHERE em.user_id = $1::uuid
               AND em.tenant_id = $2::uuid
               AND (LOWER(r.slug) = LOWER($3) OR LOWER(r.slug) = LOWER($4))
               AND granted.id = p.id
          )
        ) = TRUE
        ORDER BY p.slug`,
      [subject, tenantId, currentRole, legacyRole],
    );
    return rows.flatMap((row) => typeof row.slug === 'string' && knownPermissions.has(row.slug) ? [row.slug as Permission] : []);
  }
}
