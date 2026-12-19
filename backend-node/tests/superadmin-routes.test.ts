import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { AuthenticationError } from "../src/modules/auth/token-verifier.js";
import type { CanonicalRole, Permission } from "../src/modules/authorization/rbac.js";

type Row = Record<string, unknown>;

function fakeExecute(handler: (text: string) => Row[] | void) {
  const execute = async (query: { queryChunks?: unknown[] }) => {
    const chunks = query.queryChunks ?? [];
    let text = "";
    for (const chunk of chunks) {
      if (chunk === null || chunk === undefined) text += "?";
      else if (typeof chunk === "string") text += chunk;
      else if (Array.isArray((chunk as { value?: string[] }).value))
        text += (chunk as { value: string[] }).value.join("");
      else text += String(chunk);
    }
    const produced = handler(text);
    return { rows: produced ?? [] };
  };
  return { execute };
}

const superAdminMembership = {
  tenantId: "tenant-a",
  stationIds: ["station-a"],
  role: "SUPERADMIN" as CanonicalRole,
  permissions: ["subscriptions.view", "subscriptions.manage"] as Permission[],
};

const config = {
  NODE_ENV: "test" as const,
  LOG_LEVEL: "silent" as const,
  FRONTEND_URL: "http://localhost:5173",
  NEON_AUTH_BASE_URL: "http://localhost:5173",
};

function buildSuperAdminApp(dbExecute: (text: string) => Row[] | void) {
  const db = fakeExecute(dbExecute) as unknown as {
    execute: ReturnType<typeof fakeExecute>["execute"];
  };

  const authHandler = async (token: string) => {
    if (token !== "super-token") throw new AuthenticationError();
    return { subject: "super-user", email: "s@x", expiresAt: 2_000_000_000 };
  };

  return buildApp({
    config,
    database: { health: { ping: async () => undefined }, db },
    tokenVerifier: { verify: authHandler },
    neonAuthClient: {} as never,
    memberships: {
      listActiveMemberships: async () => [superAdminMembership],
    },
    logger: false,
  });
}

function superAdminDb(extra: (text: string) => Row[] | void) {
  return (text: string) => {
    if (text.includes("tenant_members") && text.includes("SUPERADMIN")) {
      return [{ id: 1 }];
    }
    return extra(text);
  };
}

describe("SuperAdmin routes", () => {
  it("GET /api/v1/superadmin/plans lists all plans", async () => {
    const app = await buildSuperAdminApp(superAdminDb(() => []));
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/superadmin/plans",
      headers: {
        authorization: "Bearer super-token",
        "x-tenant-id": "tenant-a",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { plans: Array<{ code: string }> };
    expect(body.plans.map((p) => p.code)).toEqual([
      "STARTER",
      "PRO",
      "ENTERPRISE",
    ]);
    await app.close();
  });

  it("GET /api/v1/superadmin/plans/PRO returns plan details", async () => {
    const app = await buildSuperAdminApp(superAdminDb(() => []));
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/superadmin/plans/PRO",
      headers: {
        authorization: "Bearer super-token",
        "x-tenant-id": "tenant-a",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().plan.code).toBe("PRO");
    await app.close();
  });

  it("GET /api/v1/superadmin/plans/UNKNOWN returns 400 (invalid enum)", async () => {
    const app = await buildSuperAdminApp(superAdminDb(() => []));
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/superadmin/plans/UNKNOWN",
      headers: {
        authorization: "Bearer super-token",
        "x-tenant-id": "tenant-a",
      },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("GET /api/v1/superadmin/tenants/:id/entitlements returns effective entitlements", async () => {
    const dbExecute = superAdminDb((text: string) => {
      if (text.includes("tenants") && text.includes("subscription_plans")) {
        return [{ plan_code: "STARTER", entitlements: { maxStations: 1 } }];
      }
      if (text.includes("COUNT(*)") && text.includes("tenants")) {
        return [{ count: "1" }];
      }
      return [];
    });
    const app = await buildSuperAdminApp(dbExecute);
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/superadmin/tenants/550e8400-e29b-41d4-a716-446655440000/entitlements",
      headers: {
        authorization: "Bearer super-token",
        "x-tenant-id": "tenant-a",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tenantId).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(res.json().entitlements.maxStations).toBe(1);
    await app.close();
  });

  it("returns 401 with invalid token", async () => {
    const app = await buildSuperAdminApp(superAdminDb(() => []));
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/superadmin/plans",
      headers: {
        authorization: "Bearer wrong-token",
        "x-tenant-id": "tenant-a",
      },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});
