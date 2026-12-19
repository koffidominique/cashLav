import { describe, expect, it } from "vitest";
import {
  SubscriptionAnalyticsService,
  type PlanUsageReport,
} from "../src/modules/subscription/subscription-analytics.js";

type Row = Record<string, unknown>;

function fakeSqlExecute(results: Row[][] | ((callIndex: number) => Row[] | void)) {
  let callIndex = 0;
  const handler =
    typeof results === "function"
      ? results
      : () => {
          const result = results[callIndex] ?? [];
          callIndex++;
          return result;
        };
  const execute = async (query: { queryChunks?: unknown[] }) => {
    const chunks = query.queryChunks ?? [];
    let text = "";
    for (const chunk of chunks) {
      if (chunk === null || chunk === undefined) {
        text += "?";
      } else if (typeof chunk === "string") {
        text += chunk;
      } else if (Array.isArray((chunk as { value?: string[] }).value)) {
        text += (chunk as { value: string[] }).value.join("");
      } else {
        text += String(chunk);
      }
    }
    const produced = handler();
    return { rows: produced ?? [] };
  };
  return { execute } as unknown as { execute: typeof execute };
}

const mainRow = {
  tenant_count: "5",
  active_count: "3",
  avg_stations: "1.5",
  avg_washers: "3.0",
  avg_managers: "1.0",
};

const zeroMainRow = {
  tenant_count: "0",
  active_count: "0",
  avg_stations: "0",
  avg_washers: "0",
  avg_managers: "0",
};

const adoptedRow = [{ adopted_count: "5" }];
const zeroAdoptedRow = [{ adopted_count: "0" }];

describe("SubscriptionAnalyticsService", () => {
  describe("getPlanUsageReport", () => {
    it("returns usage report for all plans", async () => {
      // STARTER: 1 main + 2 adoptions; PRO: 1 main + 13 adoptions; ENTERPRISE: 1 main + 13 adoptions
      const results: Row[][] = [];
      results.push([mainRow], adoptedRow, adoptedRow); // STARTER: 3 calls
      results.push([zeroMainRow], ...Array(13).fill(zeroAdoptedRow)); // PRO: 14 calls
      results.push([zeroMainRow], ...Array(13).fill(zeroAdoptedRow)); // ENTERPRISE: 14 calls
      const db = fakeSqlExecute(results);
      const service = new SubscriptionAnalyticsService(db as never);
      const reports = await service.getPlanUsageReport();
      expect(reports).toHaveLength(3);
      expect(reports[0].planCode).toBe("STARTER");
      expect(reports[0].tenantCount).toBe(5);
      expect(reports[0].activeTenantCount).toBe(3);
    });

    it("handles zero tenants for a plan", async () => {
      const results: Row[][] = [];
      results.push([zeroMainRow], ...Array(2).fill(zeroAdoptedRow)); // STARTER: 3 calls
      results.push([zeroMainRow], ...Array(13).fill(zeroAdoptedRow)); // PRO: 14 calls
      results.push([zeroMainRow], ...Array(13).fill(zeroAdoptedRow)); // ENTERPRISE: 14 calls
      const db = fakeSqlExecute(results);
      const service = new SubscriptionAnalyticsService(db as never);
      const reports = await service.getPlanUsageReport();
      expect(reports[0].tenantCount).toBe(0);
      expect(reports[0].avgStations).toBe(0);
    });
  });

  describe("getFeatureAdoptionByPlan", () => {
    it("returns feature adoption for each plan", async () => {
      const db = fakeSqlExecute([
        [{ total: "5" }],
        [{ total: "3" }],
        [{ total: "0" }],
      ]);
      const service = new SubscriptionAnalyticsService(db as never);
      const adoption = await service.getFeatureAdoptionByPlan();
      expect(adoption.STARTER).toBeDefined();
      expect(adoption.PRO).toBeDefined();
      expect(adoption.ENTERPRISE).toBeDefined();
      expect(adoption.STARTER[0].percentage).toBe(100);
    });
  });

  describe("predictUpgrades", () => {
    it("returns empty when no tenants at limits", async () => {
      const db = fakeSqlExecute([
        [
          { id: "t1", plan_code: "STARTER", name: "Tenant 1" },
          { id: "t2", plan_code: "ENTERPRISE", name: "Tenant 2" },
        ],
        [{ station_count: "0", washer_count: "0", manager_count: "0" }],
        [{ station_count: "999", washer_count: "999", manager_count: "999" }],
      ]);
      const service = new SubscriptionAnalyticsService(db as never);
      const predictions = await service.predictUpgrades();
      expect(predictions).toEqual([]);
    });

    it("predicts upgrade for tenant at STARTER limit", async () => {
      const db = fakeSqlExecute([
        [{ id: "t1", plan_code: "STARTER", name: "Tenant Limit" }],
        [{ station_count: "1", washer_count: "5", manager_count: "1" }],
      ]);
      const service = new SubscriptionAnalyticsService(db as never);
      const predictions = await service.predictUpgrades();
      expect(predictions).toHaveLength(1);
      expect(predictions[0].tenantId).toBe("t1");
      expect(predictions[0].currentPlan).toBe("STARTER");
      expect(predictions[0].recommendedPlan).toBe("PRO");
      expect(predictions[0].potentialMonthlyIncreaseFCFA).toBe(10000);
    });
  });
});
