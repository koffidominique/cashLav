import { sql, type SQL } from 'drizzle-orm';
import { loyaltyState } from './ticket-loyalty-guard.js';

interface Executor { execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>; }

export interface OrderPricingInput {
  tenantId: string;
  stationId: string;
  vehicleCategory: string;
  basePriceFCFA: number;
  vehiclePlate?: string | undefined;
  vehicleModel?: string | undefined;
  clientName?: string | undefined;
  clientPhone?: string | undefined;
  extraOptionIds?: string[] | undefined;
}

export interface OrderPricing {
  optionsPriceFCFA: number;
  optionNames: string[];
  discountFCFA: number;
  totalFCFA: number;
  isLoyaltyFree: boolean;
}

export type OrderPricingResult =
  | { ok: true; pricing: OrderPricing }
  | { ok: false; code: string; message: string };

/**
 * Resolves add-on options against the station catalogue and, when the plan
 * explicitly enables loyalty/CRM, locks or creates the customer row and
 * applies the 10th-wash offer. `enforceLoyalty` orders fail closed when the
 * entitlement is missing or malformed instead of quoting an unverified price.
 */
export async function priceOrder(tx: Executor, input: OrderPricingInput, enforceLoyalty: boolean): Promise<OrderPricingResult> {
  let optionsPriceFCFA = 0;
  const optionNames: string[] = [];
  const optionIds = [...new Set(input.extraOptionIds ?? [])];
  if (optionIds.length) {
    const rows = await tx.execute(sql`SELECT name, price_fcfa FROM services
      WHERE tenant_id = ${input.tenantId} AND station_id = ${input.stationId}
        AND is_active
        AND id::text IN (${sql.join(optionIds.map(id => sql`${id}`), sql`, `)})`);
    if (rows.rows.length !== optionIds.length) {
      return { ok: false, code: 'ORDER_OPTIONS_UNAVAILABLE', message: 'Option indisponible pour cette station' };
    }
    for (const row of rows.rows) {
      const price = Number(row.price_fcfa ?? 0);
      if (!Number.isSafeInteger(price) || price < 0) {
        return { ok: false, code: 'ORDER_OPTIONS_UNAVAILABLE', message: 'Tarif d’option invalide' };
      }
      optionsPriceFCFA += price;
      optionNames.push(String(row.name));
    }
  }

  let discountFCFA = 0;
  let isLoyaltyFree = false;
  if (enforceLoyalty) {
    const state = await loyaltyState(tx, input.tenantId);
    if (state === 'unknown') {
      return { ok: false, code: 'LOYALTY_UNAVAILABLE', message: 'Tarification fidélité indisponible' };
    }
    if (state === 'enabled') {
      const plate = (input.vehiclePlate ?? '').trim().toUpperCase();
      if (plate) {
        const existing = await tx.execute(sql`SELECT wash_count FROM customers_loyalty
          WHERE tenant_id = ${input.tenantId} AND UPPER(license_plate) = ${plate} FOR UPDATE`);
        const row = existing.rows[0];
        if (row) {
          const washCount = Number(row.wash_count ?? 0);
          isLoyaltyFree = washCount > 0 && washCount % 10 === 9;
        } else {
          await tx.execute(sql`INSERT INTO customers_loyalty
            (tenant_id, license_plate, client_name, client_phone, vehicle_model, category, wash_count, total_spent_fcfa, last_visit_at)
            VALUES (${input.tenantId}, ${plate}, ${input.clientName || null}, ${input.clientPhone || null},
              ${input.vehicleModel || null}, ${input.vehicleCategory}, 0, 0, NOW())
            ON CONFLICT (tenant_id, license_plate) DO NOTHING`);
        }
      }
    }
  }
  if (isLoyaltyFree) discountFCFA = input.basePriceFCFA;
  const totalFCFA = Math.max(0, input.basePriceFCFA + optionsPriceFCFA - discountFCFA);
  return { ok: true, pricing: { optionsPriceFCFA, optionNames, discountFCFA, totalFCFA, isLoyaltyFree } };
}
