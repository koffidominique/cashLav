import { describe, expect, it, vi } from "vitest";
import {
  EntitlementsEngine,
  EntitlementLimitError,
  FeatureAccessDeniedError,
  FeatureAccessGuard,
  SUBSCRIPTION_PLANS,
  type ActorMembership,
  type PlanEntitlements,
  type ResourceScope,
} from "../src/modules/subscription/entitlements-engine.js";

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

const tenantEntitlements: PlanEntitlements = {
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
};

describe("EntitlementsEngine", () => {
  describe("getPlanEntitlements", () => {
    it("returns planCode and entitlements from the tenant", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "PRO", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getPlanEntitlements("tenant-a");
      expect(result.planCode).toBe("PRO");
      expect(result.entitlements).toEqual(tenantEntitlements);
    });

    it("throws when tenant is not found", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      await expect(engine.getPlanEntitlements("missing")).rejects.toThrow(
        "Tenant introuvable",
      );
    });
  });

  describe("getCurrentUsage", () => {
    it("aggregates stations, washers and managers counts", async () => {
      const calls: string[] = [];
      const db = fakeSqlExecute((text) => {
        calls.push(text);
        if (text.includes("stations WHERE tenant_id")) return [{ count: "2" }];
        if (text.includes("washers")) return [{ count: "3" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "1" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const usage = await engine.getCurrentUsage("tenant-a");
      expect(usage).toEqual({ stations: 2, washers: 3, managers: 1 });
      expect(calls).toHaveLength(3);
    });
  });

  describe("canCreateStation / canCreateWasher / canCreateManager", () => {
    it("returns true when under the limit", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("stations WHERE tenant_id")) return [{ count: "0" }];
        if (text.includes("washers")) return [{ count: "1" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "0" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      expect(await engine.canCreateStation("tenant-a")).toBe(true);
      expect(await engine.canCreateWasher("tenant-a")).toBe(true);
      expect(await engine.canCreateManager("tenant-a")).toBe(true);
    });

    it("returns false when at the limit", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("stations WHERE tenant_id")) return [{ count: "1" }];
        if (text.includes("washers")) return [{ count: "5" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "1" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      expect(await engine.canCreateStation("tenant-a")).toBe(false);
      expect(await engine.canCreateWasher("tenant-a")).toBe(false);
      expect(await engine.canCreateManager("tenant-a")).toBe(false);
    });
  });

  describe("hasFeatureAccess / requireFeature", () => {
    it("returns true for an enabled feature", async () => {
      const ents = { ...tenantEntitlements, allowInventoryModule: true };
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: ents }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      expect(await engine.hasFeatureAccess("tenant-a", "allowInventoryModule")).toBe(
        true,
      );
      expect(await engine.hasFeatureAccess("tenant-a", "allowAdvancedReports")).toBe(
        false,
      );
    });

    it("throws FeatureAccessDeniedError when feature is disabled", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      await expect(
        engine.requireFeature("tenant-a", "allowCrossStationAnalytics"),
      ).rejects.toBeInstanceOf(FeatureAccessDeniedError);
    });
  });

  describe("requireStationLimit / requireWasherLimit / requireManagerLimit", () => {
    it("throws EntitlementLimitError when station limit exceeded", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("stations WHERE tenant_id")) return [{ count: "1" }];
        if (text.includes("washers")) return [{ count: "0" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "0" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      await expect(engine.requireStationLimit("tenant-a")).rejects.toBeInstanceOf(
        EntitlementLimitError,
      );
    });
  });

  describe("getUsageSummary", () => {
    it("returns plan, usage and features summary", async () => {
      const proPlan = SUBSCRIPTION_PLANS.find((p) => p.code === "PRO")!;
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "PRO", entitlements: proPlan.entitlements }];
        }
        if (text.includes("stations WHERE tenant_id")) return [{ count: "2" }];
        if (text.includes("washers")) return [{ count: "3" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "1" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const summary = await engine.getUsageSummary("tenant-a");
      expect(summary.planCode).toBe("PRO");
      expect(summary.planName).toBe("PRO");
      expect(summary.priceFCFA).toBe(18000);
      expect(summary.usage.stations).toEqual({ current: 2, limit: 3 });
      expect(summary.features.inventoryModule).toBe(true);
      expect(summary.features.crossStationAnalytics).toBe(true);
    });
  });

  describe("getEffectiveEntitlements", () => {
    it("returns base plan entitlements when tenant is consistent", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("COUNT(*)") && text.includes("tenants")) {
          return [{ count: "1" }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getEffectiveEntitlements("tenant-a");
      expect(result).toEqual(tenantEntitlements);
    });

    it("merges override data when present and not expired", async () => {
      const overridden = { ...tenantEntitlements, allowCrossStationAnalytics: true };
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("COUNT(*)") && text.includes("tenants")) {
          return [{ count: "0" }];
        }
        if (text.includes("plan_overrides")) {
          return [
            {
              override_data: JSON.stringify({
                allowCrossStationAnalytics: true,
                maxStations: 999,
              }),
            },
          ];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getEffectiveEntitlements("tenant-a");
      expect(result.allowCrossStationAnalytics).toBe(true);
      expect(result.maxStations).toBe(999);
      expect(result.maxWashers).toBe(tenantEntitlements.maxWashers);
    });

    it("falls back to STARTER plan when tenant lookup fails", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("SELECT plan_code FROM tenants")) {
          return [{ plan_code: "STARTER" }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getEffectiveEntitlements("missing");
      const starter = SUBSCRIPTION_PLANS.find((p) => p.code === "STARTER");
      expect(result).toEqual(starter!.entitlements);
    });
  });

  describe("validatePlanCompatibility", () => {
    it("returns compatible when target plan differs from current", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.validatePlanCompatibility("tenant-a", "PRO");
      expect(result.compatible).toBe(true);
      expect(result.message).toBe("Plan compatible");
    });

    it("returns incompatible when target plan is not found", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.validatePlanCompatibility("tenant-a", "UNKNOWN");
      expect(result.compatible).toBe(false);
      expect(result.message).toBe("Plan cible introuvable");
    });

    it("returns incompatible when already on the target plan", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "PRO", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.validatePlanCompatibility("tenant-a", "PRO");
      expect(result.compatible).toBe(false);
      expect(result.message).toBe("Déjà sur ce plan");
    });
  });

  describe("calculateUpgradeSavings", () => {
    it("computes monthly and annual savings", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      const savings = engine.calculateUpgradeSavings("STARTER", "PRO");
      expect(savings.monthly).toBe(10000);
      expect(savings.annual).toBe(120000);
    });

    it("returns zero savings when target is cheaper or equal", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      expect(engine.calculateUpgradeSavings("PRO", "STARTER")).toEqual({
        monthly: 0,
        annual: 0,
      });
      expect(engine.calculateUpgradeSavings("STARTER", "STARTER")).toEqual({
        monthly: 0,
        annual: 0,
      });
    });

    it("returns zero savings for unknown plans", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      expect(engine.calculateUpgradeSavings("UNKNOWN", "PRO")).toEqual({
        monthly: 0,
        annual: 0,
      });
    });
  });

  describe("getPlanByCode", () => {
    it("returns the plan definition for a known code", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      const plan = engine.getPlanByCode("ENTERPRISE");
      expect(plan?.code).toBe("ENTERPRISE");
      expect(plan?.priceFCFA).toBe(35000);
    });

    it("returns undefined for an unknown code", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      expect(engine.getPlanByCode("UNKNOWN")).toBeUndefined();
    });
  });

  describe("FeatureAccessGuard", () => {
    const actor: ActorMembership = {
      userId: "user-1",
      tenantId: "tenant-a",
      stationIds: ["station-1"],
      role: "OWNER",
      active: true,
      permissions: ["subscriptions.view"],
    };

    const scope: ResourceScope = { tenantId: "tenant-a" };

    const baseRequest = {
      actor,
      tenantId: "tenant-a",
      feature: "allowInventoryModule" as const,
      scope,
    };

    it("denies access when actor is inactive", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      const decision = await guard.canAccess({
        ...baseRequest,
        actor: { ...actor, active: false },
      });
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toBe("INACTIVE");
    });

    it("denies access when actor lacks permission", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      const decision = await guard.canAccess({
        ...baseRequest,
        actor: { ...actor, permissions: [] },
        permission: "subscriptions.manage",
      });
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toBe("PERMISSION_DENIED");
    });

    it("denies access when feature is not entitled", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      const decision = await guard.canAccess({
        ...baseRequest,
        feature: "allowCrossStationAnalytics",
      });
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toBe("FEATURE_NOT_ENTITLED");
      expect(decision.planCode).toBe("STARTER");
    });

    it("allows access when RBAC and entitlement both pass", async () => {
      const ents = { ...tenantEntitlements, allowCrossStationAnalytics: true };
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: ents }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      const decision = await guard.canAccess({
        ...baseRequest,
        feature: "allowCrossStationAnalytics",
      });
      expect(decision.allowed).toBe(true);
      expect(decision.reason).toBe("ALLOW");
    });

    it("requireAccess throws FeatureAccessDeniedError when denied", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      await expect(
        guard.requireAccess({
          ...baseRequest,
          feature: "allowCrossStationAnalytics",
        }),
      ).rejects.toBeInstanceOf(FeatureAccessDeniedError);
    });

    it("requireAccess resolves when access is granted", async () => {
      const ents = { ...tenantEntitlements, allowCrossStationAnalytics: true };
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: ents }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const guard = new FeatureAccessGuard(engine);
      await expect(
        guard.requireAccess({
          ...baseRequest,
          feature: "allowCrossStationAnalytics",
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe("getEffectiveEntitlements edge cases", () => {
    it("falls back to STARTER entitlements when tenant plan code is unknown", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("subscription_plans")) {
          return [];
        }
        if (text.includes("SELECT plan_code FROM tenants")) {
          return [{ plan_code: "UNKNOWN_PLAN" }];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getEffectiveEntitlements("tenant-a");
      const starter = SUBSCRIPTION_PLANS.find((p) => p.code === "STARTER");
      expect(result).toEqual(starter!.entitlements);
    });

    it("throws EntitlementLimitError when tenant not found in fallback path", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = new EntitlementsEngine(db as never);
      await expect(
        engine.getEffectiveEntitlements("missing"),
      ).rejects.toBeInstanceOf(EntitlementLimitError);
    });

    it("returns base entitlements when inconsistent but no override exists", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("COUNT(*)") && text.includes("tenants")) {
          return [{ count: "0" }];
        }
        if (text.includes("plan_overrides")) {
          return [];
        }
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      const result = await engine.getEffectiveEntitlements("tenant-a");
      expect(result).toEqual(tenantEntitlements);
    });
  });

  describe("requireWasherLimit / requireManagerLimit", () => {
    it("throws EntitlementLimitError when washer limit exceeded", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("washers")) return [{ count: "5" }];
        if (text.includes("stations WHERE tenant_id")) return [{ count: "0" }];
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "0" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      await expect(
        engine.requireWasherLimit("tenant-a"),
      ).rejects.toBeInstanceOf(EntitlementLimitError);
    });

    it("throws EntitlementLimitError when manager limit exceeded", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: tenantEntitlements }];
        }
        if (text.includes("members") && text.includes("MANAGER"))
          return [{ count: "1" }];
        if (text.includes("stations WHERE tenant_id")) return [{ count: "0" }];
        if (text.includes("washers")) return [{ count: "0" }];
        return [];
      });
      const engine = new EntitlementsEngine(db as never);
      await expect(
        engine.requireManagerLimit("tenant-a"),
      ).rejects.toBeInstanceOf(EntitlementLimitError);
    });
  });
});
