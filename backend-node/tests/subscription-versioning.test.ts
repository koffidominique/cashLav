import { describe, expect, it } from "vitest";
import {
  PlanVersioningService,
  type PlanVersionRecord,
} from "../src/modules/subscription/subscription-versioning.js";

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

function toSnakeRow(v: PlanVersionRecord): Row {
  return {
    id: v.id,
    tenant_id: v.tenantId,
    plan_code: v.planCode,
    entitlements: v.entitlements,
    changed_at: v.changedAt,
    changed_by: v.changedBy,
    reason: v.reason,
  };
}

const baseVersion: PlanVersionRecord = {
  id: "v1",
  tenantId: "tenant-a",
  planCode: "STARTER",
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
  changedAt: "2026-12-01T00:00:00Z",
  changedBy: "admin-1",
  reason: "Initial plan",
};

const proVersion: PlanVersionRecord = {
  ...baseVersion,
  id: "v2",
  planCode: "PRO",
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
  changedAt: "2026-12-15T00:00:00Z",
  changedBy: "admin-1",
  reason: "Upgrade to PRO",
};

describe("PlanVersioningService", () => {
  describe("recordPlanVersion", () => {
    it("records a new plan version and returns it", async () => {
      const db = fakeSqlExecute(() => [
        {
          id: "v-new",
          tenant_id: "tenant-a",
          plan_code: "PRO",
          entitlements: proVersion.entitlements,
          changed_at: "2026-12-20T00:00:00Z",
          changed_by: "admin-1",
          reason: "Upgrade",
        },
      ]);
      const service = new PlanVersioningService(db as never);
      const version = await service.recordPlanVersion(
        "tenant-a",
        "PRO",
        "admin-1",
        "Upgrade",
      );
      expect(version.id).toBe("v-new");
      expect(version.planCode).toBe("PRO");
      expect(version.reason).toBe("Upgrade");
    });

    it("throws when plan code is unknown", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      await expect(
        service.recordPlanVersion("tenant-a", "UNKNOWN", "admin-1"),
      ).rejects.toThrow("Plan UNKNOWN introuvable");
    });
  });

  describe("getPlanVersionHistory", () => {
    it("returns ordered version history", async () => {
      const db = fakeSqlExecute(() => [toSnakeRow(baseVersion), toSnakeRow(proVersion)]);
      const service = new PlanVersioningService(db as never);
      const history = await service.getPlanVersionHistory("tenant-a");
      expect(history).toHaveLength(2);
      expect(history[0].planCode).toBe("STARTER");
      expect(history[1].planCode).toBe("PRO");
    });

    it("returns empty array when no versions exist", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      const history = await service.getPlanVersionHistory("tenant-empty");
      expect(history).toEqual([]);
    });
  });

  describe("getPlanVersion", () => {
    it("returns a specific version by ID", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("WHERE id =")) {
          return [toSnakeRow(proVersion)];
        }
        return [];
      });
      const service = new PlanVersioningService(db as never);
      const version = await service.getPlanVersion("v2");
      expect(version).not.toBeNull();
      expect(version!.id).toBe("v2");
      expect(version!.planCode).toBe("PRO");
    });

    it("returns null when version not found", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      const version = await service.getPlanVersion("missing");
      expect(version).toBeNull();
    });
  });

  describe("rollbackToVersion", () => {
    it("creates a new version rolling back to target", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("WHERE id =")) {
          return [toSnakeRow(baseVersion)];
        }
        if (text.includes("INSERT INTO plan_versions")) {
          return [
            {
              id: "v-rollback",
              tenant_id: "tenant-a",
              plan_code: "STARTER",
              entitlements: baseVersion.entitlements,
              changed_at: "2026-12-20T00:00:00Z",
              changed_by: "admin-1",
              reason: "Rollback vers version v1",
            },
          ];
        }
        return [];
      });
      const service = new PlanVersioningService(db as never);
      const version = await service.rollbackToVersion(
        "tenant-a",
        "v1",
        "admin-1",
      );
      expect(version.id).toBe("v-rollback");
      expect(version.planCode).toBe("STARTER");
      expect(version.reason).toBe("Rollback vers version v1");
    });

    it("throws when target version not found", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      await expect(
        service.rollbackToVersion("tenant-a", "missing", "admin-1"),
      ).rejects.toThrow("Version de plan introuvable");
    });

    it("throws when version belongs to different tenant", async () => {
      const db = fakeSqlExecute(() => [
        toSnakeRow({ ...baseVersion, tenantId: "tenant-b" }),
      ]);
      const service = new PlanVersioningService(db as never);
      await expect(
        service.rollbackToVersion("tenant-a", "v1", "admin-1"),
      ).rejects.toThrow("Cette version n'appartient pas à ce tenant");
    });
  });

  describe("compareVersions", () => {
    it("computes differences between two versions", async () => {
      let callCount = 0;
      const db = fakeSqlExecute(() => {
        callCount++;
        if (callCount === 1) {
          return [toSnakeRow(baseVersion)];
        }
        if (callCount === 2) {
          return [toSnakeRow(proVersion)];
        }
        return [];
      });
      const service = new PlanVersioningService(db as never);
      const comparison = await service.compareVersions("v1", "v2");
      expect(comparison.fromVersion.planCode).toBe("STARTER");
      expect(comparison.toVersion.planCode).toBe("PRO");
      expect(comparison.changed.maxStations).toEqual({ from: 1, to: 3 });
      expect(comparison.changed.allowLoyaltyCRM).toEqual({ from: false, to: true });
      expect(comparison.unchanged.allowInventoryModule).toBe(true);
    });

    it("throws when a version is not found", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      await expect(
        service.compareVersions("v1", "missing"),
      ).rejects.toThrow("Une des versions demandées est introuvable");
    });
  });

  describe("getCurrentPlanVersion", () => {
    it("returns the most recent version", async () => {
      const db = fakeSqlExecute(() => [toSnakeRow(proVersion), toSnakeRow(baseVersion)]);
      const service = new PlanVersioningService(db as never);
      const current = await service.getCurrentPlanVersion("tenant-a");
      expect(current).not.toBeNull();
      expect(current!.planCode).toBe("PRO");
    });

    it("returns null when no versions exist", async () => {
      const db = fakeSqlExecute(() => []);
      const service = new PlanVersioningService(db as never);
      const current = await service.getCurrentPlanVersion("tenant-empty");
      expect(current).toBeNull();
    });
  });
});
