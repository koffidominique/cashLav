import { describe, expect, it, vi } from "vitest";
import {
  TicketsService,
  hashTicketRequest,
  type TicketRecord,
  type TicketCreationResult,
} from "../src/modules/tickets/tickets-service-tx.js";
import type { CanonicalRole, Permission } from "../src/modules/authorization/rbac.js";

type Row = Record<string, unknown>;

/** Minimal fake: each tx.execute receives a Drizzle SQL object; we route on the embedded SQL string. */
function fakeDb(handler: (query: string, rows: Row[]) => Row[] | void) {
  const execute = async (query: { queryChunks?: unknown[] }) => {
    const text = (query.queryChunks ?? [])
      .map((chunk) =>
        chunk === null || chunk === undefined
          ? "?"
          : typeof chunk === "string"
            ? chunk
            : Array.isArray((chunk as { value?: string[] }).value)
              ? (chunk as { value: string[] }).value.join("")
              : "?",
      )
      .join("");
    const currentRows: Row[] = [];
    const produced = handler(text, currentRows);
    return { rows: produced ?? currentRows };
  };
  const tx = {
    execute,
  };
  return {
    transaction: async <T>(fn: (tx: typeof tx) => Promise<T>) => fn(tx),
    execute,
  } as unknown as {
    transaction: <T>(fn: (tx: { execute: typeof execute }) => Promise<T>) => Promise<T>;
    execute: typeof execute;
  };
}

const pkgRow = {
  name: "Standard",
  prices_fcfa: { VOITURE: 2000 },
} satisfies Row;

function baseCommand() {
  return {
    tenantId: "tenant-a",
    stationId: "station-a",
    vehicleCategory: "VOITURE",
    servicePackageId: "pkg-1",
  };
}

describe("TicketsService (transactional)", () => {
  it("creates a ticket with a counter-based number and stores idempotency response", async () => {
    const stored: Row[] = [];
    let counter = 0;
    const db = fakeDb((query, rows) => {
      if (query.includes("idempotency_keys") && query.includes("INSERT")) {
        rows.push({ response_status: 0, response_body: null });
        return;
      }
      if (query.includes("UPDATE idempotency_keys")) {
        stored.push({ updated: true });
        return;
      }
      if (query.includes("service_packages")) return [pkgRow];
      if (query.includes("tenant_ticket_counters")) {
        counter += 1;
        return [{ last_number: counter }];
      }
      if (query.includes("INSERT INTO wash_tickets")) {
        return [{ id: "ticket-1", ticket_number: "TK26010001" } as Row];
      }
      return [];
    });
    const service = new TicketsService(db);
    const result = await service.createTicket(baseCommand(), "key-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ticket.ticket_number).toBe("TK26010001");
    }
    expect(stored).toHaveLength(1); // idempotency response persisted
  });

  it("replays the stored response for a known idempotency key", async () => {
    const replayTicket: TicketRecord = {
      id: "ticket-1",
      ticket_number: "TK26010001",
    };
    const db = fakeDb((query) => {
      if (query.includes("idempotency_keys") && query.includes("INSERT"))
        return [];
      if (query.includes("FROM idempotency_keys")) {
        return [{ response_status: 201, response_body: replayTicket, request_hash: hashTicketRequest(baseCommand()) } as Row];
      }
      throw new Error("should not touch tickets on replay: " + query);
    });
    const service = new TicketsService(db);
    const result = await service.createTicket(baseCommand(), "key-1");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.ticket).toEqual(replayTicket);
  });

   it("rejects an idempotency key reused with a different payload", async () => {
    const db = fakeDb((query) => {
      if (query.includes("idempotency_keys") && query.includes("INSERT")) return [];
      if (query.includes("FROM idempotency_keys")) return [];
      throw new Error("should not touch tickets: " + query);
    });
    const service = new TicketsService(db);
    const result = await service.createTicket(
      { ...baseCommand(), vehiclePlate: "AB123CD" },
      "key-1",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.kind).toBe("conflict");
  });

  it("fails with 404 mapping when the package does not exist", async () => {
     const db = fakeDb((query, rows) => {
       if (query.includes("idempotency_keys") && query.includes("INSERT")) {
         rows.push({ response_status: 0, response_body: null });
         return;
       }
       if (query.includes("service_packages")) return [];
       throw new Error("unexpected: " + query);
     });
     const service = new TicketsService(db);
     const result = await service.createTicket(baseCommand(), undefined);
     expect(result.ok).toBe(false);
     if (!result.ok) {
       expect(result.failure.kind).toBe("not_found");
     }
   });

  it("uses no idempotency path when key is absent (direct create)", async () => {
    let touchedTickets = false;
    const db = fakeDb((query, rows) => {
      if (query.includes("service_packages")) return [pkgRow];
      if (query.includes("tenant_ticket_counters")) return [{ last_number: 7 }];
      if (query.includes("INSERT INTO wash_tickets")) {
        touchedTickets = true;
        return [{ id: "ticket-9", ticket_number: "TK26010007" } as Row];
      }
      if (query.includes("idempotency_keys"))
        throw new Error("no key expected");
      return [];
    });
    const service = new TicketsService(db);
    const result = await service.createTicket(baseCommand(), undefined);
    expect(result.ok).toBe(true);
    expect(touchedTickets).toBe(true);
  });
});

describe("Ticket route availability", () => {
  it("returns 503 without starting an unverified transaction", async () => {
    const { buildApp } = await import("../src/app.js");
    const { AuthenticationError } = await import("../src/modules/auth/token-verifier.js");
    const config = { NODE_ENV: "test" as const, LOG_LEVEL: "silent" as const, FRONTEND_URL: "http://localhost:5173" };
    const tokenVerifier = {
      verify: async (token: string) => {
        if (token !== "trusted-token") throw new AuthenticationError();
        return { subject: "u1", email: "e@x", expiresAt: 2_000_000_000 };
      },
    };
    const memberships = {
      listActiveMemberships: async () => [
        { tenantId: "tenant-a", stationIds: ["station-a"], role: "CASHIER" as CanonicalRole, permissions: ["tickets.create"] as Permission[] },
      ],
    };
    const failingDb = {
      execute: async () => ({ rows: [] }),
      transaction: vi.fn(async () => {
        throw new Error("DB does not support transactions");
      }),
    };
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db: failingDb },
      tokenVerifier,
      memberships,
      logger: false,
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/tickets",
      headers: {
        authorization: "Bearer trusted-token",
        "x-tenant-id": "tenant-a",
        "x-station-id": "station-a",
        "idempotency-key": "key-fail",
      },
      payload: {
        tenantId: "tenant-a",
        stationId: "station-a",
        vehicleCategory: "BERLINE",
        servicePackageId: "pkg-1",
      },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe("TICKETS_UNAVAILABLE");
    expect(failingDb.transaction).not.toHaveBeenCalled();
    await app.close();
  });
});
