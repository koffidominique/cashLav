import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { SUBSCRIPTION_PLANS, type PlanEntitlements } from "./entitlements-engine.js";

export interface PlanVersionRecord {
  id: string;
  tenantId: string;
  planCode: string;
  entitlements: PlanEntitlements;
  changedAt: string;
  changedBy: string | undefined;
  reason: string | undefined;
}

export interface PlanVersionComparison {
  fromVersion: PlanVersionRecord;
  toVersion: PlanVersionRecord;
  added: Record<string, boolean | number>;
  removed: Record<string, boolean | number>;
  changed: Record<string, { from: boolean | number; to: boolean | number }>;
  unchanged: Record<string, boolean | number>;
}

export class PlanVersioningService {
  constructor(private readonly db: Database) {}

  async recordPlanVersion(
    tenantId: string,
    planCode: string,
    changedBy?: string,
    reason?: string,
  ): Promise<PlanVersionRecord> {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.code === planCode);
    if (!plan) {
      throw new Error(`Plan ${planCode} introuvable`);
    }

    const result = await this.db.execute(sql`
      INSERT INTO plan_versions (tenant_id, plan_code, entitlements, changed_by, reason)
      VALUES (${tenantId}, ${planCode}, ${JSON.stringify(plan.entitlements)}, ${changedBy ?? null}, ${reason ?? null})
      RETURNING id, tenant_id, plan_code, entitlements, changed_at, changed_by, reason
    `);

    const row = result.rows[0]!;
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      planCode: String(row.plan_code),
      entitlements: row.entitlements as PlanEntitlements,
      changedAt: String(row.changed_at),
      changedBy: row.changed_by ? String(row.changed_by) : undefined,
      reason: row.reason ? String(row.reason) : undefined,
    };
  }

  async getPlanVersionHistory(tenantId: string): Promise<PlanVersionRecord[]> {
    const result = await this.db.execute(sql`
      SELECT id, tenant_id, plan_code, entitlements, changed_at, changed_by, reason
      FROM plan_versions
      WHERE tenant_id = ${tenantId}
      ORDER BY changed_at DESC
    `);

    return result.rows.map((row) => ({
      id: String(row.id),
      tenantId: String(row.tenant_id),
      planCode: String(row.plan_code),
      entitlements: row.entitlements as PlanEntitlements,
      changedAt: String(row.changed_at),
      changedBy: row.changed_by ? String(row.changed_by) : undefined,
      reason: row.reason ? String(row.reason) : undefined,
    }));
  }

  async getPlanVersion(versionId: string): Promise<PlanVersionRecord | null> {
    const result = await this.db.execute(sql`
      SELECT id, tenant_id, plan_code, entitlements, changed_at, changed_by, reason
      FROM plan_versions
      WHERE id = ${versionId}
      LIMIT 1
    `);

    if (result.rows.length === 0) return null;
    const row = result.rows[0]!;
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      planCode: String(row.plan_code),
      entitlements: row.entitlements as PlanEntitlements,
      changedAt: String(row.changed_at),
      changedBy: row.changed_by ? String(row.changed_by) : undefined,
      reason: row.reason ? String(row.reason) : undefined,
    };
  }

  async rollbackToVersion(tenantId: string, versionId: string, changedBy?: string): Promise<PlanVersionRecord> {
    const target = await this.getPlanVersion(versionId);
    if (!target) {
      throw new Error("Version de plan introuvable");
    }

    if (target.tenantId !== tenantId) {
      throw new Error("Cette version n'appartient pas à ce tenant");
    }

    return this.recordPlanVersion(tenantId, target.planCode, changedBy, `Rollback vers version ${versionId}`);
  }

  async compareVersions(
    fromVersionId: string,
    toVersionId: string,
  ): Promise<PlanVersionComparison> {
    const from = await this.getPlanVersion(fromVersionId);
    const to = await this.getPlanVersion(toVersionId);
    if (!from || !to) {
      throw new Error("Une des versions demandées est introuvable");
    }

    const fromEnts = from.entitlements;
    const toEnts = to.entitlements;
    const keys = new Set([...Object.keys(fromEnts), ...Object.keys(toEnts)]);

    const added: Record<string, boolean | number> = {};
    const removed: Record<string, boolean | number> = {};
    const changed: Record<string, { from: boolean | number; to: boolean | number }> = {};
    const unchanged: Record<string, boolean | number> = {};

    for (const key of keys) {
      const fromVal = fromEnts[key as keyof PlanEntitlements];
      const toVal = toEnts[key as keyof PlanEntitlements];

      if (fromVal === undefined && toVal !== undefined) {
        added[key] = toVal;
      } else if (toVal === undefined && fromVal !== undefined) {
        removed[key] = fromVal;
      } else if (fromVal !== toVal) {
        changed[key] = { from: fromVal, to: toVal };
      } else {
        unchanged[key] = toVal;
      }
    }

    return {
      fromVersion: from,
      toVersion: to,
      added,
      removed,
      changed,
      unchanged,
    };
  }

  async getCurrentPlanVersion(tenantId: string): Promise<PlanVersionRecord | null> {
    const history = await this.getPlanVersionHistory(tenantId);
    return history.length > 0 ? (history[0] as PlanVersionRecord) : null;
  }
}
