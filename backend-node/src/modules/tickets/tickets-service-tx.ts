import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";

export interface CreateTicketCommand {
  tenantId: string;
  stationId: string;
  vehicleCategory: string;
  servicePackageId: string;
  vehiclePlate?: string;
  clientName?: string;
}

export interface TicketRecord extends Record<string, unknown> {
  id: string;
  ticket_number: string;
}

export interface TicketPackageRow extends Record<string, unknown> {
  name: string;
  prices_fcfa: Record<string, number>;
}

export type TicketCreationFailure =
  | { kind: "not_found"; message: string }
  | { kind: "conflict"; message: string; ticket: TicketRecord };

export type TicketCreationResult =
  | { ok: true; ticket: TicketRecord }
  | { ok: false; failure: TicketCreationFailure };

interface IdempotencyKeyRow {
  response_status: number;
  response_body: unknown;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(",")}}`;
}

/** Deterministic fingerprint of a creation command, used for idempotency replay. */
export function hashTicketRequest(command: CreateTicketCommand): string {
  return createHash("sha256").update(stableStringify(command)).digest("hex");
}

/**
 * Transactional ticket creation for the Node backend.
 *
 * Replaces the naive `SELECT COUNT(*)` numbering (race-prone under
 * concurrent device creation) with a row-locked tenant counter, and adds
 * durable PostgreSQL idempotency: replaying the same key with the same
 * command fingerprint returns the original response, while a key reused with
 * a different payload is rejected. Package lookup is tenant scoped and the
 * requested vehicle category must be priced by the package.
 *
 * Failures use explicit discriminated results; nothing is thrown for
 * expected business outcomes so routes can map them to HTTP codes.
 */
export class TicketsService {
  constructor(private readonly db: Database) {}

  async createTicket(
    command: CreateTicketCommand,
    idempotencyKey: string | undefined,
  ): Promise<TicketCreationResult> {
    const requestHash = idempotencyKey ? hashTicketRequest(command) : undefined;

    return this.db.transaction(async (tx) => {
      // Durable idempotency: an existing key replayed within its window
      // returns the stored response without touching the tickets table.
      if (idempotencyKey) {
        const stored = await tx.execute(sql`
          INSERT INTO idempotency_keys (key, tenant_id, request_hash, response_status, response_body)
          VALUES (${idempotencyKey}, ${command.tenantId}, ${requestHash}, 0, NULL)
          ON CONFLICT (key) DO NOTHING
          RETURNING response_status, response_body
        `);
        const claimed = (stored.rows[0] ?? null) as unknown as
          | IdempotencyKeyRow
          | null;
        if (!claimed) {
          const existing = await tx.execute(sql`
            SELECT response_status, response_body
              FROM idempotency_keys
             WHERE key = ${idempotencyKey}
               AND tenant_id = ${command.tenantId}
               AND request_hash = ${requestHash}
               AND response_status <> 0
               AND created_at > now() - interval '24 hours'
          `);
          const replay = (existing.rows[0] ?? null) as unknown as
            | IdempotencyKeyRow
            | null;
          if (!replay) {
            return {
              ok: false,
              failure: {
                kind: "conflict",
                message: "Clé d'idempotence déjà utilisée pour une autre requête",
                ticket: { id: "", ticket_number: "" },
              },
            };
          }
          return {
            ok: true,
            ticket: (replay.response_body ?? {}) as TicketRecord,
          };
        }
      }

      const packagesResult = await tx.execute(sql`
        SELECT * FROM service_packages
         WHERE id = ${command.servicePackageId}
           AND tenant_id = ${command.tenantId}
      `);
      const pkg = packagesResult.rows[0] as TicketPackageRow | undefined;
      if (!pkg) {
        return {
          ok: false,
          failure: { kind: "not_found", message: "Service package not found" },
        };
      }
      const prices = (pkg.prices_fcfa ?? {}) as Record<string, number>;
      const basePrice = prices[command.vehicleCategory];
      if (typeof basePrice !== "number" || !Number.isFinite(basePrice) || basePrice <= 0) {
        return {
          ok: false,
          failure: {
            kind: "not_found",
            message: "Cette catégorie de véhicule n’est pas tarifée pour le forfait sélectionné",
          },
        };
      }

      // Serialize ticket numbering per tenant: lock the counter row so two
      // concurrent devices get distinct, gap-free (best-effort) numbers.
      const counterResult = await tx.execute(sql`
        INSERT INTO tenant_ticket_counters (tenant_id, last_number)
        VALUES (${command.tenantId}, 1)
        ON CONFLICT (tenant_id) DO UPDATE
          SET last_number = tenant_ticket_counters.last_number + 1
        RETURNING last_number
      `);
      const nextNumber = Number(
        (counterResult.rows[0] as Record<string, unknown> | undefined)
          ?.last_number ?? 1,
      );

      const now = new Date();
      const year = now.getFullYear().toString().slice(-2);
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const ticketNumber = `TK${year}${month}${String(nextNumber).padStart(4, "0")}`;

      const inserted = await tx.execute(sql`
        INSERT INTO wash_tickets (
          tenant_id, station_id, ticket_number, license_plate, category,
          package_id, package_name, client_name, status, base_price_fcfa,
          options_price_fcfa, discount_fcfa, total_fcfa, is_loyalty_free
        ) VALUES (
          ${command.tenantId}, ${command.stationId}, ${ticketNumber}, ${command.vehiclePlate || null}, ${command.vehicleCategory},
          ${command.servicePackageId}, ${pkg.name}, ${command.clientName || null}, 'EN_ATTENTE', ${basePrice},
          0, 0, ${basePrice}, false
        )
        RETURNING *
      `);
      const ticket = inserted.rows[0] as TicketRecord | undefined;
      if (!ticket) {
        return {
          ok: false,
          failure: { kind: "not_found", message: "Ticket insert failed" },
        };
      }

      if (idempotencyKey) {
        await tx.execute(sql`
          UPDATE idempotency_keys
             SET response_status = 201,
                 response_body = ${JSON.stringify(ticket)}::jsonb
           WHERE key = ${idempotencyKey}
             AND request_hash = ${requestHash}
        `);
      }

      return { ok: true, ticket };
    });
  }
}