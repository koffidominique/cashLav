import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { SUBSCRIPTION_PLANS } from "./entitlements-engine.js";

export interface UpgradeRule {
  id: string;
  tenantId: string;
  minMonthsActive: number;
  minCashSessions: number;
  noUnpaidExpenses: boolean;
  allowedTargetPlans: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpgradeValidationResult {
  allowed: boolean;
  reason?: string;
  failedConditions: string[];
  currentPlan?: string;
  targetPlan: string;
}

export class UpgradeRulesService {
  constructor(private readonly db: Database) {}

  async getOrCreateRule(tenantId: string): Promise<UpgradeRule> {
    const existing = await this.db.execute(sql`
      SELECT id, tenant_id, min_months_active, min_cash_sessions, no_unpaid_expenses, allowed_target_plans, active, created_at, updated_at
      FROM upgrade_rules
      WHERE tenant_id = ${tenantId}
      LIMIT 1
    `);

    if (existing.rows.length > 0) {
      const row = existing.rows[0]!;
      return this.mapRow(row);
    }

    const created = await this.db.execute(sql`
      INSERT INTO upgrade_rules (tenant_id, min_months_active, min_cash_sessions, no_unpaid_expenses, allowed_target_plans, active)
      VALUES (${tenantId}, 0, 0, false, '[]', true)
      RETURNING id, tenant_id, min_months_active, min_cash_sessions, no_unpaid_expenses, allowed_target_plans, active, created_at, updated_at
    `);

    return this.mapRow(created.rows[0]!);
  }

  async updateRule(
    tenantId: string,
    updates: {
      minMonthsActive?: number;
      minCashSessions?: number;
      noUnpaidExpenses?: boolean;
      allowedTargetPlans?: string[];
      active?: boolean;
    },
  ): Promise<UpgradeRule> {
    const fields: string[] = [];
    const values: unknown[] = [];

    if (updates.minMonthsActive !== undefined) {
      fields.push(`min_months_active = $${values.length + 1}`);
      values.push(updates.minMonthsActive);
    }
    if (updates.minCashSessions !== undefined) {
      fields.push(`min_cash_sessions = $${values.length + 1}`);
      values.push(updates.minCashSessions);
    }
    if (updates.noUnpaidExpenses !== undefined) {
      fields.push(`no_unpaid_expenses = $${values.length + 1}`);
      values.push(updates.noUnpaidExpenses);
    }
    if (updates.allowedTargetPlans !== undefined) {
      fields.push(`allowed_target_plans = $${values.length + 1}`);
      values.push(JSON.stringify(updates.allowedTargetPlans));
    }
    if (updates.active !== undefined) {
      fields.push(`active = $${values.length + 1}`);
      values.push(updates.active);
    }

    if (fields.length === 0) {
      return this.getOrCreateRule(tenantId);
    }

    fields.push(`updated_at = NOW()`);
    values.push(tenantId);

    const result = await this.db.execute(sql`
      UPDATE upgrade_rules
      SET ${sql.raw(fields.join(", "))}
      WHERE tenant_id = ${sql.param(tenantId)}
      RETURNING id, tenant_id, min_months_active, min_cash_sessions, no_unpaid_expenses, allowed_target_plans, active, created_at, updated_at
    `);

    if (result.rows.length === 0) {
      throw new Error("Règle d'upgrade introuvable pour ce tenant");
    }

    return this.mapRow(result.rows[0]!);
  }

  async validateUpgrade(
    tenantId: string,
    targetPlanCode: string,
  ): Promise<UpgradeValidationResult> {
    const rule = await this.getOrCreateRule(tenantId);

    if (!rule.active) {
      return {
        allowed: true,
        failedConditions: [],
        targetPlan: targetPlanCode,
      };
    }

    const targetPlan = SUBSCRIPTION_PLANS.find((p) => p.code === targetPlanCode);
    if (!targetPlan) {
      return {
        allowed: false,
        reason: `Plan cible '${targetPlanCode}' introuvable`,
        failedConditions: [`Plan cible '${targetPlanCode}' introuvable`],
        targetPlan: targetPlanCode,
      };
    }

    if (rule.allowedTargetPlans.length > 0 && !rule.allowedTargetPlans.includes(targetPlanCode)) {
      return {
        allowed: false,
        reason: `Le plan '${targetPlanCode}' n'est pas autorisé par les règles d'upgrade`,
        failedConditions: [`Plan '${targetPlanCode}' non autorisé par les règles d'upgrade`],
        targetPlan: targetPlanCode,
      };
    }

    const failedConditions: string[] = [];

    if (rule.minMonthsActive > 0) {
      const monthsActive = await this.getMonthsActive(tenantId);
      if (monthsActive < rule.minMonthsActive) {
        failedConditions.push(
          `Ancienneté insuffisante: ${monthsActive} mois actif(s), ${rule.minMonthsActive} requis`,
        );
      }
    }

    if (rule.minCashSessions > 0) {
      const cashSessions = await this.getCashSessionCount(tenantId);
      if (cashSessions < rule.minCashSessions) {
        failedConditions.push(
          `Sessions de caisse insuffisantes: ${cashSessions}, ${rule.minCashSessions} requises`,
        );
      }
    }

    if (rule.noUnpaidExpenses) {
      const hasUnpaid = await this.hasUnpaidExpenses(tenantId);
      if (hasUnpaid) {
        failedConditions.push("Dépenses impayées détectées");
      }
    }

    const result: UpgradeValidationResult = {
      allowed: failedConditions.length === 0,
      failedConditions,
      targetPlan: targetPlanCode,
    };
    if (failedConditions.length > 0) {
      result.reason = `Upgrade bloqué: ${failedConditions.join(", ")}`;
    }
    return result;
  }

  private async getMonthsActive(tenantId: string): Promise<number> {
    const result = await this.db.execute(sql`
      SELECT EXTRACT(MONTH FROM AGE(NOW(), MIN(started_at)))::int as months_active
      FROM subscriptions
      WHERE tenant_id = ${tenantId}
    `);
    return Number(result.rows[0]!.months_active) || 0;
  }

  private async getCashSessionCount(tenantId: string): Promise<number> {
    const result = await this.db.execute(sql`
      SELECT COUNT(*) as count FROM cash_sessions WHERE tenant_id = ${tenantId}
    `);
    return Number(result.rows[0]!.count) || 0;
  }

  private async hasUnpaidExpenses(tenantId: string): Promise<boolean> {
    const result = await this.db.execute(sql`
      SELECT COUNT(*) as count FROM cash_expenses WHERE tenant_id = ${tenantId} AND status != 'paid' LIMIT 1
    `);
    return Number(result.rows[0]!.count) > 0;
  }

  private mapRow(row: Record<string, unknown>): UpgradeRule {
    return {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      minMonthsActive: Number(row.min_months_active),
      minCashSessions: Number(row.min_cash_sessions),
      noUnpaidExpenses: Boolean(row.no_unpaid_expenses),
      allowedTargetPlans: Array.isArray(row.allowed_target_plans)
        ? (row.allowed_target_plans as string[])
        : (JSON.parse(String(row.allowed_target_plans)) as string[]),
      active: Boolean(row.active),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }
}
