import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../config/database.js';
import { PERMISSIONS } from '../authorization/rbac.js';
import type { AuthenticatedIdentity } from './token-verifier.js';
import type { OnboardingRequest } from './auth-types.js';

const entitlementSchema = z.object({
  maxStations: z.number().int().positive(), maxUsers: z.number().int().positive(),
  allowCrossStationAnalytics: z.boolean(), allowInventoryModule: z.boolean(),
  allowLoyaltyCRM: z.boolean(), allowCompensatingRefunds: z.boolean(),
});

const inputSchema = z.object({
  companyName: z.string().trim().min(1).max(255),
  stationName: z.string().trim().min(1).max(255),
  commune: z.string().trim().min(1).max(255),
  stationAddress: z.string().trim().max(500),
  stationPhone: z.string().trim().max(50),
  pinCode: z.string().max(0),
});

/** Creates an owner and initial station atomically. Repeated requests for the
 * same verified subject are serialized; existing memberships are never replaced. */
export class OnboardingProvisioner {
  constructor(private readonly db: Database) {}

  async create(identity: AuthenticatedIdentity, request: OnboardingRequest): Promise<void> {
    const subject = z.string().uuid().parse(identity.subject);
    const input = inputSchema.parse(request);
    const email = z.string().email().max(255).parse(identity.email);
    const tenantId = randomUUID();
    const stationId = randomUUID();
    const roleId = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${subject}, 0))`);
      const existing = await tx.execute(sql`SELECT 1 FROM erp_memberships WHERE user_id = ${subject}::uuid LIMIT 1`);
      if (existing.rows.length) return;
      const policyRows = await tx.execute(sql`SELECT p.plan_code, p.subscription_status, p.duration_days, sp.entitlements
        FROM onboarding_policy p JOIN subscription_plans sp ON sp.code = p.plan_code
        WHERE p.singleton = TRUE AND sp.is_active = TRUE AND sp.entitlements IS NOT NULL AND sp.updated_at IS NOT NULL`);
      const policy = policyRows.rows[0];
      if (!policy || !entitlementSchema.safeParse(policy.entitlements).success) throw new Error('ONBOARDING_POLICY_NOT_CONFIGURED');
      await tx.execute(sql`INSERT INTO tenants (id, name, status, plan_code, slug, owner_email)
        VALUES (${tenantId}, ${input.companyName}, 'ACTIVE', ${policy.plan_code}, ${tenantId}, ${email})`);
      const address = [input.stationAddress, input.commune].filter(Boolean).join(', ');
      await tx.execute(sql`INSERT INTO stations (id, tenant_id, name, address, phone, is_active, code, commune)
        VALUES (${stationId}, ${tenantId}, ${input.stationName}, ${address}, ${input.stationPhone || null}, true, ${stationId}, ${input.commune})`);
      await tx.execute(sql`INSERT INTO subscriptions (tenant_id, plan_code, status, current_period_start, current_period_end)
        VALUES (${tenantId}, ${policy.plan_code}, ${policy.subscription_status}, NOW(), NOW() + ${policy.duration_days} * interval '1 day')`);
      await tx.execute(sql`INSERT INTO sms_gateway_configs (tenant_id, enabled) VALUES (${tenantId}, FALSE)`);
      await tx.execute(sql`INSERT INTO tenant_members (user_id, tenant_id, role, status)
        VALUES (${subject}, ${tenantId}, 'OWNER', 'ACTIVE')`);
      await tx.execute(sql`INSERT INTO erp_memberships (user_id, tenant_id, station_id, station_ids, role)
        VALUES (${subject}, ${tenantId}, ${stationId}, ARRAY[${stationId}::uuid], 'OWNER')`);
      await tx.execute(sql`INSERT INTO roles (id, tenant_id, slug) VALUES (${roleId}, ${tenantId}, 'OWNER')`);
      for (const permission of PERMISSIONS.filter((value) => !value.startsWith('superadmin.') && !value.startsWith('admin.'))) {
        await tx.execute(sql`INSERT INTO permissions (slug) VALUES (${permission}) ON CONFLICT (slug) DO NOTHING`);
        await tx.execute(sql`INSERT INTO role_permissions (role_id, permission_id)
          SELECT ${roleId}::uuid, id FROM permissions WHERE slug = ${permission} ON CONFLICT DO NOTHING`);
      }
    });
  }
}
