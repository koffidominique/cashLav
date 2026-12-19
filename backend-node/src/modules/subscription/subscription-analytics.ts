import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { SUBSCRIPTION_PLANS } from "./entitlements-engine.js";

export interface PlanUsageReport {
  planCode: string;
  planName: string;
  tenantCount: number;
  activeTenantCount: number;
  avgStations: number;
  avgWashers: number;
  avgManagers: number;
  featureAdoption: Record<string, { adopted: number; percentage: number }>;
}

export interface FeatureAdoptionEntry {
  feature: string;
  adoptedBy: number;
  totalTenants: number;
  percentage: number;
}

export interface UpgradePrediction {
  tenantId: string;
  tenantName: string | undefined;
  currentPlan: string;
  recommendedPlan: string;
  confidence: number;
  reasons: string[];
  potentialMonthlyIncreaseFCFA: number;
}

export class SubscriptionAnalyticsService {
  constructor(private readonly db: Database) {}

  async getPlanUsageReport(): Promise<PlanUsageReport[]> {
    const reports: PlanUsageReport[] = [];

    for (const plan of SUBSCRIPTION_PLANS) {
      const result = await this.db.execute(sql`
        SELECT
          COUNT(*) as tenant_count,
          COUNT(CASE WHEN s.status = 'ACTIVE' THEN 1 END) as active_count,
          AVG(CASE WHEN t.max_stations IS NOT NULL THEN t.max_stations::numeric ELSE 0 END) as avg_stations,
          AVG(CASE WHEN t.max_washers IS NOT NULL THEN t.max_washers::numeric ELSE 0 END) as avg_washers,
          AVG(CASE WHEN t.max_managers IS NOT NULL THEN t.max_managers::numeric ELSE 0 END) as avg_managers
        FROM tenants t
        LEFT JOIN subscriptions s ON s.tenant_id = t.id AND s.status = 'ACTIVE'
        WHERE t.plan_code = ${plan.code}
      `);

      const row = result.rows[0]!;
      const tenantCount = Number(row.tenant_count);
      const activeCount = Number(row.active_count);

      const featureAdoption: Record<string, { adopted: number; percentage: number }> = {};
      const entitlements = plan.entitlements;

      for (const [key, value] of Object.entries(entitlements)) {
        if (typeof value === 'boolean' && value === true) {
          const adoptionResult = await this.db.execute(sql`
            SELECT COUNT(*) as adopted_count
            FROM tenants
            WHERE plan_code = ${plan.code}
          `);
          const adopted = Number(adoptionResult.rows[0]!.adopted_count);
          featureAdoption[key] = {
            adopted,
            percentage: tenantCount > 0 ? Math.round((adopted / tenantCount) * 100) : 0,
          };
        }
      }

      reports.push({
        planCode: plan.code,
        planName: plan.name,
        tenantCount,
        activeTenantCount: activeCount,
        avgStations: Math.round(Number(row.avg_stations) * 100) / 100,
        avgWashers: Math.round(Number(row.avg_washers) * 100) / 100,
        avgManagers: Math.round(Number(row.avg_managers) * 100) / 100,
        featureAdoption,
      });
    }

    return reports;
  }

  async getFeatureAdoptionByPlan(): Promise<Record<string, FeatureAdoptionEntry[]>> {
    const adoption: Record<string, FeatureAdoptionEntry[]> = {};

    for (const plan of SUBSCRIPTION_PLANS) {
      const tenantResult = await this.db.execute(sql`
        SELECT COUNT(*) as total FROM tenants WHERE plan_code = ${plan.code}
      `);
      const totalTenants = Number(tenantResult.rows[0]!.total);

      const entries: FeatureAdoptionEntry[] = [];
      for (const [key, value] of Object.entries(plan.entitlements)) {
        if (typeof value === 'boolean' && value === true) {
          entries.push({
            feature: key,
            adoptedBy: totalTenants,
            totalTenants,
            percentage: totalTenants > 0 ? 100 : 0,
          });
        }
      }
      adoption[plan.code] = entries;
    }

    return adoption;
  }

  async predictUpgrades(): Promise<UpgradePrediction[]> {
    const predictions: UpgradePrediction[] = [];

    const tenantsResult = await this.db.execute(sql`
      SELECT t.id, t.plan_code, t.name
      FROM tenants t
      ORDER BY t.id
    `);

    for (const row of tenantsResult.rows) {
      const tenantId = String(row.id);
      const currentPlanCode = String(row.plan_code);
      const currentPlan = SUBSCRIPTION_PLANS.find((p) => p.code === currentPlanCode);

      if (!currentPlan) continue;

      const usageResult = await this.db.execute(sql`
        SELECT
          (SELECT COUNT(*) FROM stations WHERE tenant_id = ${tenantId}) as station_count,
          (SELECT COUNT(*) FROM washers w JOIN members m ON m.tenant_id = w.tenant_id WHERE w.tenant_id = ${tenantId}) as washer_count,
          (SELECT COUNT(*) FROM members WHERE tenant_id = ${tenantId} AND role = 'MANAGER' AND is_active = TRUE) as manager_count
      `);

      const usage = usageResult.rows[0]!;
      const stationCount = Number(usage.station_count);
      const washerCount = Number(usage.washer_count);
      const managerCount = Number(usage.manager_count);

      const currentEnts = currentPlan.entitlements;
      const atLimit =
        stationCount >= currentEnts.maxStations ||
        washerCount >= currentEnts.maxWashers ||
        managerCount >= currentEnts.maxManagers;

      if (!atLimit) continue;

      const nextPlan = this.getNextPlan(currentPlanCode);
      if (!nextPlan) continue;

      predictions.push({
        tenantId,
        tenantName: row.name ? String(row.name) : undefined,
        currentPlan: currentPlanCode,
        recommendedPlan: nextPlan.code,
        confidence: 0.8,
        reasons: [
          `Limite atteinte sur le plan ${currentPlanCode}`,
          `Stations: ${stationCount}/${currentEnts.maxStations}`,
          `Laveurs: ${washerCount}/${currentEnts.maxWashers}`,
          `Managers: ${managerCount}/${currentEnts.maxManagers}`,
        ],
        potentialMonthlyIncreaseFCFA: nextPlan.priceFCFA - currentPlan.priceFCFA,
      });
    }

    return predictions;
  }

  private getNextPlan(currentPlanCode: string): typeof SUBSCRIPTION_PLANS[number] | undefined {
    const order: string[] = ["STARTER", "PRO", "ENTERPRISE"];
    const currentIndex = order.indexOf(currentPlanCode);
    if (currentIndex < 0 || currentIndex >= order.length - 1) return undefined;
    const nextCode = order[currentIndex + 1];
    return SUBSCRIPTION_PLANS.find((p) => p.code === nextCode);
  }
}
