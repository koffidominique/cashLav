import { describe, expect, it, vi } from "vitest";
import { SuperAdminPlanService } from "../src/modules/subscription/superadmin/superadmin-plan-service.js";
import { SuperAdminOverrideService } from "../src/modules/subscription/superadmin/superadmin-override-service.js";
import { EntitlementsEngine, type PlanEntitlements } from "../src/modules/subscription/entitlements-engine.js";

type Row = Record<string, unknown>;

function fakeSqlExecute(handler: (text: string) => Row[] | void) {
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
    const produced = handler(text);
    return { rows: produced ?? [] };
  };
  return { execute } as unknown as { execute: typeof execute };
}

const baseEngine = {
  getPlanByCode: vi.fn(),
  getEffectiveEntitlements: vi.fn(),
} as unknown as Partial<EntitlementsEngine>;

describe("SuperAdminPlanService", () => {
  describe("listPlans", () => {
    it("returns all subscription plans", () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminPlanService(db as never, engine);
      const result = service.listPlans();
      expect(result.plans).toHaveLength(3);
      expect(result.plans.map((p) => p.code)).toEqual([
        "STARTER",
        "PRO",
        "ENTERPRISE",
      ]);
    });
  });

  describe("getPlan", () => {
    it("returns the plan when it exists", () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      vi.mocked(engine.getPlanByCode).mockReturnValue({
        code: "PRO",
        name: "PRO",
        priceFCFA: 18000,
        description: "Pro plan",
        trialDays: 14,
        entitlements: {},
      });
      const service = new SuperAdminPlanService(db as never, engine);
      const result = service.getPlan("PRO");
      expect(result).not.toBeNull();
      expect(result?.plan.code).toBe("PRO");
    });

    it("returns null when the plan does not exist", () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      vi.mocked(engine.getPlanByCode).mockReturnValue(undefined);
      const service = new SuperAdminPlanService(db as never, engine);
      expect(service.getPlan("UNKNOWN" as any)).toBeNull();
    });
  });

  describe("updateEntitlements", () => {
    it("throws when the plan does not exist", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminPlanService(db as never, engine);
      await expect(
        service.updateEntitlements("STARTER", { maxStations: 5 }),
      ).rejects.toThrow("Plan STARTER introuvable");
    });

    it("merges the patch with existing entitlements and persists", async () => {
      let persisted = "";
      const db = fakeSqlExecute((text) => {
        if (text.includes("SELECT entitlements FROM subscription_plans")) {
          return [{ entitlements: { maxStations: 1, allowInventoryModule: true } }];
        }
        if (text.includes("UPDATE subscription_plans")) {
          persisted = text;
          return [];
        }
        return [];
      });
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminPlanService(db as never, engine);
      const result = await service.updateEntitlements("PRO", {
        maxStations: 10,
        allowAdvancedReports: true,
      });
      expect(result.ok).toBe(true);
      expect(result.code).toBe("PRO");
      expect(result.entitlements).toEqual({
        maxStations: 10,
        allowInventoryModule: true,
        allowAdvancedReports: true,
      });
      expect(persisted).toContain("UPDATE subscription_plans");
      expect(persisted).toContain("::jsonb");
    });
  });
});

describe("SuperAdminOverrideService", () => {
  describe("applyOverride", () => {
    it("throws when the tenant does not exist", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminOverrideService(db as never, engine);
      await expect(
        service.applyOverride("missing", {}, null),
      ).rejects.toThrow("Tenant missing introuvable");
    });

    it("applies an override and returns ok", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("SELECT id FROM tenants WHERE id")) {
          return [{ id: "tenant-a" }];
        }
        return [];
      });
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminOverrideService(db as never, engine);
      const result = await service.applyOverride(
        "tenant-a",
        { allowCrossStationAnalytics: true },
        null,
      );
      expect(result.ok).toBe(true);
      expect(result.tenantId).toBe("tenant-a");
    });

    it("applies an override with an expiration date", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("SELECT id FROM tenants WHERE id")) {
          return [{ id: "tenant-a" }];
        }
        return [];
      });
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminOverrideService(db as never, engine);
      const result = await service.applyOverride(
        "tenant-a",
        { maxStations: 50 },
        "2027-01-01T00:00:00Z",
      );
      expect(result.ok).toBe(true);
    });
  });

  describe("deleteOverride", () => {
    it("deletes the override and returns ok", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      const service = new SuperAdminOverrideService(db as never, engine);
      const result = await service.deleteOverride("tenant-a");
      expect(result.ok).toBe(true);
      expect(result.tenantId).toBe("tenant-a");
    });
  });

  describe("getEffectiveEntitlements", () => {
    it("delegates to the engine and returns entitlements", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = { ...baseEngine } as EntitlementsEngine;
      vi.mocked(engine.getEffectiveEntitlements).mockResolvedValue({
        maxStations: 10,
        maxWashers: 20,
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
      } as PlanEntitlements);
      const service = new SuperAdminOverrideService(db as never, engine);
      const result = await service.getEffectiveEntitlements("tenant-a");
      expect(result.tenantId).toBe("tenant-a");
      const ents = result.entitlements as unknown as { maxStations: number; maxWashers: number };
      expect(ents.maxStations).toBe(10);
      expect(ents.maxWashers).toBe(20);
    });
  });
});
