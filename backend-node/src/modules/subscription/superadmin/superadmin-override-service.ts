import { sql } from "drizzle-orm";
import type { Database } from "../../../config/database.js";
import { EntitlementsEngine } from "../entitlements-engine.js";
import type {
  TenantOverrideResult,
  TenantPlanOverride,
  EffectiveEntitlementsResult,
} from "./types.js";

export class SuperAdminOverrideService {
  constructor(private readonly db: Database, private readonly engine: EntitlementsEngine) {}

  async applyOverride(
    tenantId: string,
    overrideData: Record<string, unknown>,
    expiresAt: string | null,
  ): Promise<TenantOverrideResult> {
    const tenant = await this.db.execute(sql`SELECT id FROM tenants WHERE id = ${tenantId}`);
    if (tenant.rows.length === 0) {
      throw new Error(`Tenant ${tenantId} introuvable`);
    }

    await this.db.execute(sql`
      INSERT INTO plan_overrides (tenant_id, override_data, expires_at, created_at)
      VALUES (${tenantId}, ${JSON.stringify(overrideData)}::jsonb, ${expiresAt ?? null}, NOW())
      ON CONFLICT (tenant_id) DO UPDATE
      SET override_data = EXCLUDED.override_data,
          expires_at = EXCLUDED.expires_at,
          updated_at = NOW()
    `);

    return { ok: true, tenantId };
  }

  async deleteOverride(tenantId: string): Promise<TenantOverrideResult> {
    await this.db.execute(sql`DELETE FROM plan_overrides WHERE tenant_id = ${tenantId}`);
    return { ok: true, tenantId };
  }

  async getEffectiveEntitlements(tenantId: string): Promise<EffectiveEntitlementsResult> {
    const entitlements = await this.engine.getEffectiveEntitlements(tenantId);
    return { tenantId, entitlements: entitlements as unknown as Record<string, unknown> };
  }
}
