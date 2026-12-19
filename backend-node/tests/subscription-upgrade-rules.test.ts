import { describe, expect, it } from "vitest";
import {
  UpgradeRulesService,
  type UpgradeValidationResult,
} from "../src/modules/subscription/subscription-upgrade-rules.js";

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

describe("UpgradeRulesService", () => {
  describe("getOrCreateRule", () => {
    it("creates a default rule when none exists", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 0,
          min_cash_sessions: 0,
          no_unpaid_expenses: false,
          allowed_target_plans: [],
          active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const rule = await service.getOrCreateRule("tenant-a");
      expect(rule.minMonthsActive).toBe(0);
      expect(rule.active).toBe(true);
      expect(rule.allowedTargetPlans).toEqual([]);
    });

    it("returns existing rule when one exists", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 3,
          min_cash_sessions: 10,
          no_unpaid_expenses: true,
          allowed_target_plans: ["PRO"],
          active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const rule = await service.getOrCreateRule("tenant-a");
      expect(rule.minMonthsActive).toBe(3);
      expect(rule.noUnpaidExpenses).toBe(true);
      expect(rule.allowedTargetPlans).toEqual(["PRO"]);
    });
  });

  describe("updateRule", () => {
    it("updates rule fields", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 6,
          min_cash_sessions: 10,
          no_unpaid_expenses: true,
          allowed_target_plans: ["PRO", "ENTERPRISE"],
          active: false,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-02T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const rule = await service.updateRule("tenant-a", {
        minMonthsActive: 6,
        active: false,
      });
      expect(rule.minMonthsActive).toBe(6);
      expect(rule.active).toBe(false);
    });
  });

  describe("validateUpgrade", () => {
    it("allows upgrade when rule is inactive", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 3,
          min_cash_sessions: 10,
          no_unpaid_expenses: true,
          allowed_target_plans: [],
          active: false,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const result = await service.validateUpgrade("tenant-a", "ENTERPRISE");
      expect(result.allowed).toBe(true);
      expect(result.failedConditions).toEqual([]);
    });

    it("rejects unknown target plan", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 0,
          min_cash_sessions: 0,
          no_unpaid_expenses: false,
          allowed_target_plans: [],
          active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const result = await service.validateUpgrade("tenant-a", "UNKNOWN");
      expect(result.allowed).toBe(false);
      expect(result.failedConditions).toContain("Plan cible 'UNKNOWN' introuvable");
    });

    it("rejects plan not in allowed target plans", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "r1",
          tenant_id: "tenant-a",
          min_months_active: 0,
          min_cash_sessions: 0,
          no_unpaid_expenses: false,
          allowed_target_plans: ["PRO"],
          active: true,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
        },
      ]);
      const service = new UpgradeRulesService(db as never);
      const result = await service.validateUpgrade("tenant-a", "ENTERPRISE");
      expect(result.allowed).toBe(false);
      expect(result.failedConditions).toContain(
        "Plan 'ENTERPRISE' non autorisé par les règles d'upgrade",
      );
    });

    it("rejects when min months active not met", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("allowed_target_plans")) {
          return [
            {
              id: "r1",
              tenant_id: "tenant-a",
              min_months_active: 3,
              min_cash_sessions: 0,
              no_unpaid_expenses: false,
              allowed_target_plans: [],
              active: true,
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("MIN(started_at)")) {
          return [{ months_active: 1 }];
        }
        return [];
      });
      const service = new UpgradeRulesService(db as never);
      const result = await service.validateUpgrade("tenant-a", "PRO");
      expect(result.allowed).toBe(false);
      expect(result.failedConditions).toContain(
        "Ancienneté insuffisante: 1 mois actif(s), 3 requis",
      );
    });

    it("allows upgrade when all conditions met", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("allowed_target_plans")) {
          return [
            {
              id: "r1",
              tenant_id: "tenant-a",
              min_months_active: 1,
              min_cash_sessions: 5,
              no_unpaid_expenses: false,
              allowed_target_plans: [],
              active: true,
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("MIN(started_at)")) {
          return [{ months_active: 6 }];
        }
        if (text.includes("cash_sessions")) {
          return [{ count: "10" }];
        }
        return [];
      });
      const service = new UpgradeRulesService(db as never);
      const result = await service.validateUpgrade("tenant-a", "PRO");
      expect(result.allowed).toBe(true);
      expect(result.failedConditions).toEqual([]);
    });
  });
});
