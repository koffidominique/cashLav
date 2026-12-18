import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { reserveWasher, occupyWasher } from "./ticket-washer.js";
import { priceOrder } from "./ticket-order-pricing.js";
import { reserveConsumables, consumeReserved } from "./ticket-inventory.js";

export interface CreateTicketCommand {
  tenantId: string;
  stationId: string;
  vehicleCategory: string;
  servicePackageId: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  enforceLoyalty?: boolean;
  extraOptionIds?: string[];
  clientName?: string;
  clientPhone?: string;
  washBayId?: string;
  washerId?: string;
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
  | { kind: "conflict"; message: string; ticket: TicketRecord; code?: string };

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

/** Transactional creation with durable idempotency and scoped resources. */
export class TicketsService {
  constructor(private readonly db: Database) {}

  async createTicket(
    command: CreateTicketCommand,
    idempotencyKey: string | undefined,
  ): Promise<TicketCreationResult> {
    const requestHash = idempotencyKey ? hashTicketRequest(command) : undefined;

    return this.db.transaction(async (tx) => {
      const abandon = async (failure: TicketCreationFailure): Promise<TicketCreationResult> => {
        if (idempotencyKey) await tx.execute(sql`DELETE FROM idempotency_keys
          WHERE key = ${idempotencyKey} AND tenant_id = ${command.tenantId} AND request_hash = ${requestHash}`);
        return { ok: false, failure };
      };
      if (idempotencyKey) {
        const stored = await tx.execute(sql`
          INSERT INTO idempotency_keys (key, tenant_id, request_hash, response_status, response_body)
          VALUES (${idempotencyKey}, ${command.tenantId}, ${requestHash}, 0, NULL)
          ON CONFLICT (key) DO NOTHING
          RETURNING response_status, response_body
        `);
        const claimed = (stored.rows[0] ?? null) as unknown as IdempotencyKeyRow | null;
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
          const replay = (existing.rows[0] ?? null) as unknown as IdempotencyKeyRow | null;
          if (!replay) {
            return { ok: false, failure: { kind: "conflict", message: "Clé d'idempotence déjà utilisée pour une autre requête", ticket: { id: "", ticket_number: "" } } };
          }
          return { ok: true, ticket: (replay.response_body ?? {}) as TicketRecord };
        }
      }

      const packagesResult = await tx.execute(sql`
        SELECT * FROM service_packages
         WHERE id = ${command.servicePackageId}
           AND tenant_id = ${command.tenantId}
      `);
      const pkg = packagesResult.rows[0] as TicketPackageRow | undefined;
      if (!pkg) return abandon({ kind: "not_found", message: "Service package not found" });
      const prices = (pkg.prices_fcfa ?? {}) as Record<string, number>;
      const basePrice = prices[command.vehicleCategory];
      if (typeof basePrice !== "number" || !Number.isFinite(basePrice) || basePrice <= 0) {
        return abandon({ kind: "not_found", message: "Cette catégorie de véhicule n’est pas tarifée pour le forfait sélectionné" });
      }

      const priced = await priceOrder(tx, {
        tenantId: command.tenantId, stationId: command.stationId, vehicleCategory: command.vehicleCategory,
        basePriceFCFA: basePrice, vehiclePlate: command.vehiclePlate, vehicleModel: command.vehicleModel,
        clientName: command.clientName, clientPhone: command.clientPhone, extraOptionIds: command.extraOptionIds,
      }, command.enforceLoyalty === true);
      if (!priced.ok) return abandon({ kind: "conflict", code: priced.code, message: priced.message, ticket: { id: "", ticket_number: "" } });
      const pricing = priced.pricing;

      if (command.washBayId) {
        const bay = await tx.execute(sql`
          SELECT id FROM wash_bays
           WHERE id::text = ${command.washBayId} AND tenant_id = ${command.tenantId}
             AND station_id = ${command.stationId} AND status = 'LIBRE'
             AND current_ticket_id IS NULL FOR UPDATE
        `);
        if (!bay.rows.length) return abandon({ kind: "conflict", code: "BAY_UNAVAILABLE", message: "Baie indisponible ou hors station", ticket: { id: "", ticket_number: "" } });
      }

      if (command.washerId && (!command.washBayId || !(await reserveWasher(tx, command.tenantId, command.stationId, command.washerId)))) {
        return abandon({ kind: "conflict", code: "WASHER_UNAVAILABLE", message: "Laveur indisponible ou hors station", ticket: { id: "", ticket_number: "" } });
      }
      const stock = command.washBayId ? await reserveConsumables(tx, command.tenantId, command.stationId, pkg) : { requirements: [] };
      if (stock.error) return abandon({ kind: "conflict", code: "INVENTORY_UNAVAILABLE", message: stock.error, ticket: { id: "", ticket_number: "" } });

      const counterResult = await tx.execute(sql`
        INSERT INTO tenant_ticket_counters (tenant_id, last_number)
        VALUES (${command.tenantId}, 1)
        ON CONFLICT (tenant_id) DO UPDATE
          SET last_number = tenant_ticket_counters.last_number + 1
        RETURNING last_number
      `);
      const nextNumber = Number((counterResult.rows[0] as Record<string, unknown> | undefined)?.last_number ?? 1);

      const now = new Date();
      const year = now.getFullYear().toString().slice(-2);
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const ticketNumber = `TK${year}${month}${String(nextNumber).padStart(4, "0")}`;

      const inserted = await tx.execute(sql`
        INSERT INTO wash_tickets (
          tenant_id, station_id, ticket_number, license_plate, vehicle_model, category,
          package_id, package_name, client_name, client_phone, status, base_price_fcfa,
          extra_options, options_price_fcfa, discount_fcfa, total_fcfa, is_loyalty_free, bay_id, washer_id, started_at
        ) VALUES (
          ${command.tenantId}, ${command.stationId}, ${ticketNumber}, ${command.vehiclePlate || null}, ${command.vehicleModel || null}, ${command.vehicleCategory},
          ${command.servicePackageId}, ${pkg.name}, ${command.clientName || null}, ${command.clientPhone || null}, ${command.washBayId ? 'EN_LAVAGE' : 'EN_ATTENTE'}, ${basePrice},
          ${JSON.stringify(pricing.optionNames)}::jsonb, ${pricing.optionsPriceFCFA}, ${pricing.discountFCFA}, ${pricing.totalFCFA}, ${pricing.isLoyaltyFree}, ${command.washBayId || null}, ${command.washerId || null}, ${command.washBayId ? new Date().toISOString() : null}
        )
        RETURNING *
      `);
      const ticket = inserted.rows[0] as TicketRecord | undefined;
      if (!ticket) throw new Error('Ticket insert failed');

      if (command.washerId) await occupyWasher(tx, command.tenantId, command.stationId, command.washerId);
      if (command.washBayId) {
        await consumeReserved(tx, command.tenantId, command.stationId, ticket.id, stock.requirements);
        await tx.execute(sql`UPDATE wash_bays SET status = 'OCCUPEE', current_ticket_id = ${ticket.id}, updated_at = now()
          WHERE id::text = ${command.washBayId} AND tenant_id = ${command.tenantId} AND station_id = ${command.stationId}`);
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
