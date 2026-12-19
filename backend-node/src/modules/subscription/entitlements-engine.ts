import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import {
  authorize,
  type ActorMembership,
  type Permission,
  type ResourceScope,
} from "../authorization/rbac.js";
import type { EntitlementsCache } from "./entitlements-cache.js";
import {
  entitlementsCacheHits,
  entitlementsCacheMisses,
  entitlementsRequestDuration,
} from "./subscription-metrics.js";

export interface PlanEntitlements {
  maxStations: number;
  maxWashers: number;
  maxManagers: number;
  allowCrossStationAnalytics: boolean;
  allowInventoryModule: boolean;
  allowLoyaltyCRM: boolean;
  allowCompensatingRefunds: boolean;
  allowAdvancedPlanning: boolean;
  allowAdvancedReports: boolean;
  allowExportCSV: boolean;
  allowExportPDF: boolean;
  allowPrioritySupport: boolean;
  allowAdvancedCash: boolean;
  allowMultiStationComparison: boolean;
  allowAdvancedAnalytics: boolean;
  maxHistoryDaysCash: number;
  maxHistoryDaysTickets: number;
}

export interface SubscriptionPlan {
  code: "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  priceFCFA: number;
  description: string;
  trialDays: number;
  entitlements: PlanEntitlements;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    code: "STARTER",
    name: "STARTER",
    priceFCFA: 8000,
    description: "Pour les stations indépendantes débutantes",
    trialDays: 14,
    entitlements: {
      maxStations: 1,
      maxWashers: 5,
      maxManagers: 1,
      allowCrossStationAnalytics: false,
      allowInventoryModule: true,
      allowLoyaltyCRM: false,
      allowCompensatingRefunds: false,
      allowAdvancedPlanning: false,
      allowAdvancedReports: false,
      allowExportCSV: false,
      allowExportPDF: true,
      allowPrioritySupport: false,
      allowAdvancedCash: false,
      allowMultiStationComparison: false,
      allowAdvancedAnalytics: false,
      maxHistoryDaysCash: 90,
      maxHistoryDaysTickets: 365,
    },
  },
  {
    code: "PRO",
    name: "PRO",
    priceFCFA: 18000,
    description: "Pour les stations établies avec forte fréquentation",
    trialDays: 14,
    entitlements: {
      maxStations: 3,
      maxWashers: 20,
      maxManagers: 5,
      allowCrossStationAnalytics: true,
      allowInventoryModule: true,
      allowLoyaltyCRM: true,
      allowCompensatingRefunds: true,
      allowAdvancedPlanning: true,
      allowAdvancedReports: true,
      allowExportCSV: true,
      allowExportPDF: true,
      allowPrioritySupport: true,
      allowAdvancedCash: true,
      allowMultiStationComparison: true,
      allowAdvancedAnalytics: true,
      maxHistoryDaysCash: 9999,
      maxHistoryDaysTickets: 9999,
    },
  },
  {
    code: "ENTERPRISE",
    name: "ENTERPRISE",
    priceFCFA: 35000,
    description: "Pour les réseaux de stations multi-sites",
    trialDays: 30,
    entitlements: {
      maxStations: 999,
      maxWashers: 999,
      maxManagers: 999,
      allowCrossStationAnalytics: true,
      allowInventoryModule: true,
      allowLoyaltyCRM: true,
      allowCompensatingRefunds: true,
      allowAdvancedPlanning: true,
      allowAdvancedReports: true,
      allowExportCSV: true,
      allowExportPDF: true,
      allowPrioritySupport: true,
      allowAdvancedCash: true,
      allowMultiStationComparison: true,
      allowAdvancedAnalytics: true,
      maxHistoryDaysCash: 9999,
      maxHistoryDaysTickets: 9999,
    },
  },
];

export class EntitlementLimitError extends Error {
  public readonly code: string;
  public readonly current: number;
  public readonly limit: number;
  public readonly planCode: string;

  constructor(
    code: string,
    message: string,
    current: number,
    limit: number,
    planCode: string,
  ) {
    super(message);
    this.name = "EntitlementLimitError";
    this.code = code;
    this.current = current;
    this.limit = limit;
    this.planCode = planCode;
  }
}

export class FeatureAccessDeniedError extends Error {
  public readonly feature: string;
  public readonly planCode: string;

  constructor(feature: string, planCode: string) {
    super(
      `Fonctionnalité '${feature}' non disponible pour le plan ${planCode}`,
    );
    this.name = "FeatureAccessDeniedError";
    this.feature = feature;
    this.planCode = planCode;
  }
}

export class EntitlementsEngine {
  constructor(
    private readonly db: Database,
    private readonly cache: EntitlementsCache | null = null,
  ) {}

  getPlanByCode(code: string): SubscriptionPlan | undefined {
    return SUBSCRIPTION_PLANS.find((p) => p.code === code);
  }

  async getPlanEntitlements(
    tenantId: string,
  ): Promise<{ planCode: string; entitlements: PlanEntitlements }> {
    const result = await this.db.execute(sql`
      SELECT t.plan_code, sp.entitlements
      FROM tenants t
      JOIN subscription_plans sp ON t.plan_code = sp.code
      WHERE t.id = ${tenantId}
    `);

    if (result.rows.length === 0) {
      throw new Error("Tenant introuvable");
    }

    const row = result.rows[0]!;
    return {
      planCode: String(row.plan_code),
      entitlements: row.entitlements as PlanEntitlements,
    };
  }

  async getCurrentUsage(tenantId: string): Promise<{
    stations: number;
    washers: number;
    managers: number;
  }> {
    const [stationsResult, washersResult, managersResult] = await Promise.all([
      this.db.execute(
        sql`SELECT COUNT(*) as count FROM stations WHERE tenant_id = ${tenantId}`,
      ),
      this.db.execute(
        sql`SELECT COUNT(*) as count FROM washers w JOIN members m ON m.tenant_id = w.tenant_id WHERE w.tenant_id = ${tenantId}`,
      ),
      this.db.execute(
        sql`SELECT COUNT(*) as count FROM members WHERE tenant_id = ${tenantId} AND role = 'MANAGER' AND is_active = TRUE`,
      ),
    ]);

    return {
      stations: Number(stationsResult.rows[0]!.count),
      washers: Number(washersResult.rows[0]!.count),
      managers: Number(managersResult.rows[0]!.count),
    };
  }

  async canCreateStation(tenantId: string): Promise<boolean> {
    const { entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);
    return usage.stations < entitlements.maxStations;
  }

  async canCreateWasher(tenantId: string): Promise<boolean> {
    const { entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);
    return usage.washers < entitlements.maxWashers;
  }

  async canCreateManager(tenantId: string): Promise<boolean> {
    const { entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);
    return usage.managers < entitlements.maxManagers;
  }

  async hasFeatureAccess(
    tenantId: string,
    feature: keyof PlanEntitlements,
  ): Promise<boolean> {
    const { entitlements } = await this.getPlanEntitlements(tenantId);
    return entitlements[feature] === true;
  }

  async requireStationLimit(tenantId: string): Promise<void> {
    const { planCode, entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);

    if (usage.stations >= entitlements.maxStations) {
      throw new EntitlementLimitError(
        "STATION_LIMIT_EXCEEDED",
        `Limite de stations atteinte (${usage.stations}/${entitlements.maxStations}) pour le plan ${planCode}`,
        usage.stations,
        entitlements.maxStations,
        planCode,
      );
    }
  }

  async requireWasherLimit(tenantId: string): Promise<void> {
    const { planCode, entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);

    if (usage.washers >= entitlements.maxWashers) {
      throw new EntitlementLimitError(
        "WASHER_LIMIT_EXCEEDED",
        `Limite de laveurs atteinte (${usage.washers}/${entitlements.maxWashers}) pour le plan ${planCode}`,
        usage.washers,
        entitlements.maxWashers,
        planCode,
      );
    }
  }

  async requireManagerLimit(tenantId: string): Promise<void> {
    const { planCode, entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);

    if (usage.managers >= entitlements.maxManagers) {
      throw new EntitlementLimitError(
        "MANAGER_LIMIT_EXCEEDED",
        `Limite de managers atteinte (${usage.managers}/${entitlements.maxManagers}) pour le plan ${planCode}`,
        usage.managers,
        entitlements.maxManagers,
        planCode,
      );
    }
  }

  async requireFeature(
    tenantId: string,
    feature: keyof PlanEntitlements,
  ): Promise<void> {
    const { planCode, entitlements } = await this.getPlanEntitlements(tenantId);

    if (!entitlements[feature]) {
      throw new FeatureAccessDeniedError(feature, planCode);
    }
  }

  async getUsageSummary(tenantId: string): Promise<{
    planCode: string;
    planName: string;
    priceFCFA: number;
    usage: {
      stations: { current: number; limit: number };
      washers: { current: number; limit: number };
      managers: { current: number; limit: number };
    };
    features: Record<string, boolean>;
  }> {
    const { planCode, entitlements } = await this.getPlanEntitlements(tenantId);
    const usage = await this.getCurrentUsage(tenantId);
    const plan = SUBSCRIPTION_PLANS.find((p) => p.code === planCode);

    return {
      planCode,
      planName: plan?.name || planCode,
      priceFCFA: plan?.priceFCFA || 0,
      usage: {
        stations: { current: usage.stations, limit: entitlements.maxStations },
        washers: { current: usage.washers, limit: entitlements.maxWashers },
        managers: { current: usage.managers, limit: entitlements.maxManagers },
      },
      features: {
        crossStationAnalytics: entitlements.allowCrossStationAnalytics,
        inventoryModule: entitlements.allowInventoryModule,
        loyaltyCRM: entitlements.allowLoyaltyCRM,
        compensatingRefunds: entitlements.allowCompensatingRefunds,
        advancedPlanning: entitlements.allowAdvancedPlanning,
        advancedReports: entitlements.allowAdvancedReports,
        exportCSV: entitlements.allowExportCSV,
        exportPDF: entitlements.allowExportPDF,
        prioritySupport: entitlements.allowPrioritySupport,
        advancedCash: entitlements.allowAdvancedCash,
        multiStationComparison: entitlements.allowMultiStationComparison,
        advancedAnalytics: entitlements.allowAdvancedAnalytics,
      },
    };
  }

  async getEffectiveEntitlements(tenantId: string): Promise<PlanEntitlements> {
    const endTimer = entitlementsRequestDuration.startTimer({
      tenant_id: tenantId,
      cache_hit: 'false',
    });
    let timerEnded = false;

    const end = (labels?: { cache_hit: string }) => {
      if (!timerEnded) {
        timerEnded = true;
        endTimer(labels);
      }
    };

    try {
      const cached = await this.cache?.get(tenantId);
      if (cached) {
        entitlementsCacheHits.inc({ tenant_id: tenantId });
        end({ cache_hit: 'true' });
        return cached;
      }

      entitlementsCacheMisses.inc({ tenant_id: tenantId });

      const fromPlan = await this.getPlanEntitlements(tenantId);
      const overrideResult = await this.db.execute(sql`
        SELECT override_data FROM plan_overrides WHERE tenant_id = ${tenantId} AND expires_at IS NULL
      `);

      let result: PlanEntitlements;
      if (overrideResult.rows.length > 0) {
        const overridden = JSON.parse(
          overrideResult.rows[0]!.override_data as string,
        ) as Partial<PlanEntitlements>;
        const base = { ...fromPlan.entitlements };
        result = { ...base, ...overridden } as PlanEntitlements;
      } else {
        result = fromPlan.entitlements;
      }

      await this.cache?.set(tenantId, result);
      end({ cache_hit: 'false' });
      return result;
    } catch {
      entitlementsCacheMisses.inc({ tenant_id: tenantId });

      const tenant = await this.db.execute(sql`
        SELECT plan_code FROM tenants WHERE id = ${tenantId} LIMIT 1
      `);
      if (tenant.rows.length === 0) {
        end({ cache_hit: 'false' });
        throw new EntitlementLimitError(
          "TENANT_NOT_FOUND",
          "Tenant introuvable",
          0,
          0,
          "unknown",
        );
      }

      const planCode = String(tenant.rows[0]!.plan_code);
      const plan = this.getPlanByCode(planCode);
      const result =
        plan?.entitlements ??
        SUBSCRIPTION_PLANS.find((p) => p.code === "STARTER")!.entitlements;

      await this.cache?.set(tenantId, result);
      end({ cache_hit: 'false' });
      return result;
    }
  }

  async invalidateEntitlementsCache(tenantId: string): Promise<void> {
    await this.cache?.invalidate(tenantId);
  }

  async validatePlanCompatibility(
    tenantId: string,
    targetPlanCode: string,
  ): Promise<{ compatible: boolean; message: string }> {
    const targetPlan = this.getPlanByCode(targetPlanCode);
    if (!targetPlan) {
      return { compatible: false, message: "Plan cible introuvable" };
    }
    const { planCode } = await this.getPlanEntitlements(tenantId);
    if (planCode === targetPlanCode) {
      return { compatible: false, message: "Déjà sur ce plan" };
    }
    return { compatible: true, message: "Plan compatible" };
  }

  calculateUpgradeSavings(
    currentPlanCode: string,
    targetPlanCode: string,
  ): { monthly: number; annual: number } {
    const currentPlan = this.getPlanByCode(currentPlanCode);
    const targetPlan = this.getPlanByCode(targetPlanCode);
    if (!currentPlan || !targetPlan) {
      return { monthly: 0, annual: 0 };
    }
    const monthly = Math.max(0, targetPlan.priceFCFA - currentPlan.priceFCFA);
    return { monthly, annual: monthly * 12 };
  }
}

export interface FeatureAccessRequest {
  actor: ActorMembership;
  tenantId: string;
  feature: keyof PlanEntitlements;
  scope: ResourceScope;
  permission?: Permission;
}

export interface FeatureAccessDecision {
  allowed: boolean;
  reason: string;
  planCode?: string;
}

export class FeatureAccessGuard {
  constructor(private readonly engine: EntitlementsEngine) {}

  async canAccess(request: FeatureAccessRequest): Promise<FeatureAccessDecision> {
    const {
      actor,
      tenantId,
      feature,
      scope,
      permission = "subscriptions.view",
    } = request;

    const rbac = authorize(actor, permission, scope);
    if (!rbac.allowed) {
      return { allowed: false, reason: rbac.reason };
    }

    const planCode = (await this.engine.getPlanEntitlements(tenantId)).planCode;
    const hasEntitlement = await this.engine.hasFeatureAccess(tenantId, feature);
    if (!hasEntitlement) {
      return { allowed: false, reason: "FEATURE_NOT_ENTITLED", planCode };
    }

    return { allowed: true, reason: "ALLOW" };
  }

  async requireAccess(request: FeatureAccessRequest): Promise<void> {
    const decision = await this.canAccess(request);
    if (!decision.allowed) {
      const planCode = (
        await this.engine.getPlanEntitlements(request.tenantId)
      ).planCode;
      throw new FeatureAccessDeniedError(request.feature, planCode);
    }
  }
}
