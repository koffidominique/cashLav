import { sql } from "drizzle-orm";
import type { Database } from "../../../config/database.js";
import {
  SUBSCRIPTION_PLANS,
  EntitlementsEngine,
  type PlanEntitlements,
} from "../entitlements-engine.js";
import type {
  PlanEntitlementPatch,
  PlanModificationResult,
  SuperadminPlanCode,
} from "./types.js";

export class SuperAdminPlanService {
  constructor(private readonly db: Database, private readonly engine: EntitlementsEngine) {}

  listPlans(): { plans: typeof SUBSCRIPTION_PLANS } {
    return { plans: SUBSCRIPTION_PLANS };
  }

  getPlan(code: SuperadminPlanCode): { plan: (typeof SUBSCRIPTION_PLANS)[number] } | null {
    const plan = this.engine.getPlanByCode(code);
    if (!plan) return null;
    return { plan };
  }

  async updateEntitlements(
    code: SuperadminPlanCode,
    patch: PlanEntitlementPatch,
  ): Promise<PlanModificationResult> {
    const existing = await this.db.execute(sql`SELECT entitlements FROM subscription_plans WHERE code = ${code}`);
    if (existing.rows.length === 0) {
      throw new Error(`Plan ${code} introuvable`);
    }

    const current = (existing.rows[0] as { entitlements?: Record<string, unknown> }).entitlements ?? {};
    const merged = { ...current, ...patch } as Record<string, unknown>;

    await this.db.execute(sql`
      UPDATE subscription_plans
      SET entitlements = ${JSON.stringify(merged)}::jsonb,
          updated_at = NOW()
      WHERE code = ${code}
    `);

    return { ok: true, code, entitlements: merged };
  }
}
