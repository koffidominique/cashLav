import { describe, expect, it, vi } from "vitest";
import { SubscriptionWorkflowService } from "../src/modules/subscription/subscription-workflow-service.js";
import {
  EntitlementsEngine,
  SUBSCRIPTION_PLANS,
  type PlanEntitlements,
} from "../src/modules/subscription/entitlements-engine.js";

type Row = Record<string, unknown>;

const starterEntitlements: PlanEntitlements = {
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

function makeEngine(db: unknown) {
  return new EntitlementsEngine(db as never);
}

describe("SubscriptionWorkflowService", () => {
  describe("createSubscriptionRequest", () => {
    it("creates a NEW request and returns it", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("plan_code")) {
          return [{ plan_code: "STARTER" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const req = await service.createSubscriptionRequest("tenant-a", "PRO", "NEW");
      expect(req.status).toBe("PENDING_REVIEW");
      expect(req.requestedPlanCode).toBe("PRO");
      expect(req.amountFCFA).toBe(18000);
      expect(req.id.startsWith("sub_req_")).toBe(true);
    });

    it("throws INVALID_PLAN for unknown plan code", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await expect(
        service.createSubscriptionRequest("tenant-a", "UNKNOWN" as any, "NEW"),
      ).rejects.toThrow("Plan UNKNOWN introuvable");
    });

    it("throws EXISTING_SUBSCRIPTION when active sub exists for NEW", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("subscriptions") && text.includes("status = 'ACTIVE'")) {
          return [{ id: "sub-1", status: "ACTIVE" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await expect(
        service.createSubscriptionRequest("tenant-a", "PRO", "NEW"),
      ).rejects.toThrow("Un abonnement actif existe déjà");
    });
  });

  describe("getActiveSubscription", () => {
    it("returns the active subscription or null", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("status = 'ACTIVE'")) {
          return [{ id: "sub-1", plan_code: "PRO", status: "ACTIVE" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const sub = await service.getActiveSubscription("tenant-a");
      expect(sub?.id).toBe("sub-1");
    });

    it("returns null when no active subscription", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      expect(await service.getActiveSubscription("tenant-a")).toBeNull();
    });
  });

  describe("reviewRequest", () => {
    it("approves a request and activates the subscription", async () => {
      let updated = false;
      const db = fakeSqlExecute((text) => {
        if (text.includes("UPDATE subscription_requests") && text.includes("RETURNING")) {
          return [
            {
              id: "req-1",
              tenantId: "tenant-a",
              requestedPlanCode: "PRO",
              requestType: "UPGRADE",
              status: "APPROVED",
              requestedAt: "2026-01-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("UPDATE subscription_requests SET approved_at")) {
          return [];
        }
        if (text.includes("INSERT INTO subscriptions")) {
          return [];
        }
        if (text.includes("UPDATE tenants SET plan_code")) {
          updated = true;
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const req = await service.reviewRequest("req-1", "admin-1", true);
      expect(req.status).toBe("APPROVED");
      expect(updated).toBe(true);
    });

    it("rejects a request without activating", async () => {
      let activated = false;
      const db = fakeSqlExecute((text) => {
        if (text.includes("UPDATE subscription_requests") && text.includes("RETURNING")) {
          return [
            {
              id: "req-1",
              tenantId: "tenant-a",
              requestedPlanCode: "PRO",
              requestType: "NEW",
              status: "REJECTED",
              requestedAt: "2026-01-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("INSERT INTO subscriptions")) {
          activated = true;
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const req = await service.reviewRequest("req-1", "admin-1", false, "Not eligible");
      expect(req.status).toBe("REJECTED");
      expect(activated).toBe(false);
    });

    it("throws REQUEST_NOT_FOUND when request does not exist", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await expect(service.reviewRequest("missing", "admin-1", true)).rejects.toThrow(
        "Demande introuvable",
      );
    });
  });

  describe("cancelSubscription", () => {
    it("cancels the active subscription", async () => {
      let cancelled = false;
      const db = fakeSqlExecute((text) => {
        if (text.includes("status = 'ACTIVE'")) {
          return [{ id: "sub-1", tenant_id: "tenant-a", plan_code: "PRO", status: "ACTIVE" }];
        }
        if (text.includes("SET status = 'CANCELLED'")) {
          cancelled = true;
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await service.cancelSubscription("tenant-a", "Client request");
      expect(cancelled).toBe(true);
    });

    it("throws NO_ACTIVE_SUBSCRIPTION when none exists", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await expect(
        service.cancelSubscription("tenant-a", "reason"),
      ).rejects.toThrow("Aucun abonnement actif");
    });
  });

  describe("upgradeSubscription", () => {
    it("performs a full STARTER -> PRO upgrade path", async () => {
      const upgraded: Row[] = [];
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: starterEntitlements }];
        }
        if (text.includes("COUNT(*)") && text.includes("tenants")) {
          return [{ count: "1" }];
        }
        if (text.includes("INSERT INTO subscription_requests")) {
          return [{ id: "req-upgrade-1" }];
        }
        if (text.includes("UPDATE subscription_requests") && text.includes("RETURNING")) {
          return [
            {
              id: "req-upgrade-1",
              tenantId: "tenant-a",
              requestedPlanCode: "PRO",
              requestType: "UPGRADE",
              status: "APPROVED",
              requestedAt: "2026-01-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("INSERT INTO subscriptions")) {
          return [];
        }
        if (text.includes("UPDATE tenants SET plan_code")) {
          upgraded.push({ plan_code: "PRO" });
          return [];
        }
        if (text.includes("UPDATE subscription_requests SET approved_at")) {
          return [];
        }
        if (text.includes("SELECT plan_code FROM tenants")) {
          return [{ plan_code: "STARTER" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const result = await service.upgradeSubscription(
        "tenant-a",
        "PRO",
        "admin-1",
        "Growth plan",
      );
      expect(result.success).toBe(true);
      expect(result.message).toBe("Mise à niveau effectuée");
      expect(result.newPlan?.code).toBe("PRO");
      expect(result.savings).toEqual({ monthly: 10000, annual: 120000 });
      expect(upgraded).toHaveLength(1);
    });

    it("returns failure when target plan is not found", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const result = await service.upgradeSubscription(
        "tenant-a",
        "UNKNOWN",
        "admin-1",
      );
      expect(result.success).toBe(false);
      expect(result.message).toBe("Plan cible introuvable");
      expect(result.newPlan).toBeNull();
    });

    it("returns failure when already on the target plan", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "PRO", entitlements: starterEntitlements }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const result = await service.upgradeSubscription("tenant-a", "PRO", "admin-1");
      expect(result.success).toBe(false);
      expect(result.message).toBe("Déjà sur ce plan");
    });

    it("computes savings for ENTERPRISE upgrade", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("tenants") && text.includes("subscription_plans")) {
          return [{ plan_code: "STARTER", entitlements: starterEntitlements }];
        }
        if (text.includes("COUNT(*)") && text.includes("tenants")) {
          return [{ count: "1" }];
        }
        if (text.includes("INSERT INTO subscription_requests")) {
          return [{ id: "req-1" }];
        }
        if (text.includes("UPDATE subscription_requests") && text.includes("RETURNING")) {
          return [
            {
              id: "req-1",
              tenantId: "tenant-a",
              requestedPlanCode: "ENTERPRISE",
              requestType: "UPGRADE",
              status: "APPROVED",
              requestedAt: "2026-01-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("INSERT INTO subscriptions")) return [];
        if (text.includes("UPDATE tenants SET plan_code")) return [];
        if (text.includes("UPDATE subscription_requests SET approved_at")) return [];
        if (text.includes("SELECT plan_code FROM tenants")) {
          return [{ plan_code: "STARTER" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const result = await service.upgradeSubscription(
        "tenant-a",
        "ENTERPRISE",
        "admin-1",
      );
      expect(result.success).toBe(true);
      expect(result.savings).toEqual({ monthly: 27000, annual: 324000 });
    });
  });

  describe("processManualSubscriptionPayment", () => {
    it("updates the active subscription when payment is processed", async () => {
      let updated = false;
      const db = fakeSqlExecute((text) => {
        if (text.includes("status = 'ACTIVE'")) {
          return [{ id: "sub-1", tenant_id: "tenant-a", plan_code: "PRO", status: "ACTIVE" }];
        }
        if (text.includes("UPDATE subscriptions") && text.includes("SET updated_at")) {
          updated = true;
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await service.processManualSubscriptionPayment(
        "tenant-a",
        18000,
        "MOBILE_MONEY",
        "MM-REF-123",
      );
      expect(updated).toBe(true);
    });

    it("throws NO_ACTIVE_SUBSCRIPTION when no active subscription", async () => {
      const db = fakeSqlExecute(() => []);
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await expect(
        service.processManualSubscriptionPayment(
          "tenant-a",
          18000,
          "CASH",
          "REF",
        ),
      ).rejects.toThrow("Aucun abonnement actif");
    });
  });

  describe("listPendingRequests / getSubscriptionHistory / getRequestHistory", () => {
    it("returns lists from the database", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("subscription_requests") && text.includes("PENDING_REVIEW")) {
          return [
            {
              id: "req-1",
              tenant_id: "tenant-a",
              requested_plan_code: "PRO",
              request_type: "NEW",
              status: "PENDING_REVIEW",
              requested_at: "2026-01-01T00:00:00Z",
            },
          ];
        }
        if (text.includes("subscriptions WHERE tenant_id")) {
          return [{ id: "sub-1", plan_code: "PRO", status: "ACTIVE" }];
        }
        if (text.includes("subscription_requests WHERE tenant_id")) {
          return [{ id: "req-1", status: "APPROVED" }];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const pending = await service.listPendingRequests();
      expect(pending).toHaveLength(1);
      expect(pending[0].status).toBe("PENDING_REVIEW");

      const history = await service.getSubscriptionHistory("tenant-a");
      expect(history).toHaveLength(1);

      const requests = await service.getRequestHistory("tenant-a");
      expect(requests).toHaveLength(1);
    });
  });

  describe("checkExpiringSubscriptions / processExpiredSubscriptions", () => {
    it("marks expiring subscriptions", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("status = 'ACTIVE'") && text.includes("current_period_end")) {
          return [{ id: "sub-1", status: "ACTIVE" }];
        }
        if (text.includes("SET status = 'EXPIRING_SOON'")) {
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const expiring = await service.checkExpiringSubscriptions();
      expect(expiring).toHaveLength(1);
    });

    it("marks expired subscriptions", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("status IN")) {
          return [{ id: "sub-1", status: "ACTIVE" }];
        }
        if (text.includes("SET status = 'EXPIRED'")) {
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      const expired = await service.processExpiredSubscriptions();
      expect(expired).toHaveLength(1);
    });
  });

  describe("recordPayment", () => {
    it("records payment on a request", async () => {
      const db = fakeSqlExecute((text) => {
        if (text.includes("UPDATE subscription_requests") && text.includes("payment_recorded_at")) {
          return [];
        }
        return [];
      });
      const engine = makeEngine(db);
      const service = new SubscriptionWorkflowService(db as never, engine);
      await service.recordPayment("req-1", "BANK_TRANSFER", "REF-1", 18000);
      // no throw = success
    });
  });
});
