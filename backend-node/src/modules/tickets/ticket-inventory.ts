import { sql, type SQL } from 'drizzle-orm';

interface Executor { execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>; }
interface Requirement { itemId: string; quantityMl: number; costFCFA: number; }

/** Lock each configured item in a deterministic order before checking stock. */
export async function reserveConsumables(
  tx: Executor, tenant: string, station: string, pkg: Record<string, unknown>,
): Promise<{ requirements: Requirement[]; error?: string }> {
  const kinds = [
    ['SHAMPOO', Number(pkg.shampoo_ml ?? 0)],
    ['WAX', Number(pkg.wax_ml ?? 0)],
    ['RIM_CLEANER', Number(pkg.rim_cleaner_ml ?? 0)],
  ] as const;
  const needed = kinds.filter(([, amount]) => amount > 0);
  if (kinds.some(([, amount]) => !Number.isSafeInteger(amount) || amount < 0)) {
    return { requirements: [], error: 'Consommation du forfait invalide' };
  }
  if (!needed.length) return { requirements: [] };
  const mapped = await tx.execute(sql`SELECT c.kind, i.id, i.quantity, i.unit, i.unit_cost_fcfa
    FROM station_consumables c JOIN inventory_items i ON i.id = c.inventory_item_id
    WHERE c.tenant_id = ${tenant} AND c.station_id = ${station}
      AND i.tenant_id = ${tenant} AND i.station_id = ${station}
      AND c.kind IN (${sql.join(needed.map(([kind]) => sql`${kind}`), sql`, `)})
    ORDER BY i.id, c.kind FOR UPDATE OF i`);
  const grouped = new Map<string, Requirement>();
  for (const [kind, quantityMl] of needed) {
    const row = mapped.rows.find(value => value.kind === kind);
    if (!row || row.unit !== 'L' || row.unit_cost_fcfa == null || !Number.isSafeInteger(Number(row.unit_cost_fcfa)) || Number(row.unit_cost_fcfa) < 0) return { requirements: [], error: `Stock ${kind} non configuré en litres pour cette station` };
    const itemId = String(row.id);
    const previous = grouped.get(itemId);
    grouped.set(itemId, { itemId, quantityMl: (previous?.quantityMl ?? 0) + quantityMl, costFCFA: Number(row.unit_cost_fcfa ?? 0) });
  }
  for (const requirement of grouped.values()) {
    const row = mapped.rows.find(value => value.id === requirement.itemId)!;
    if (!Number.isFinite(Number(row.quantity)) || Math.round(Number(row.quantity) * 1000) < requirement.quantityMl) {
      return { requirements: [], error: 'Stock insuffisant pour affecter cette baie' };
    }
  }
  return { requirements: [...grouped.values()] };
}

export async function consumeReserved(
  tx: Executor, tenant: string, station: string, ticketId: string, requirements: Requirement[],
): Promise<void> {
  for (const item of requirements) {
    await tx.execute(sql`UPDATE inventory_items SET quantity = quantity - ${item.quantityMl}::numeric / 1000,
      updated_at = now() WHERE id = ${item.itemId} AND tenant_id = ${tenant} AND station_id = ${station}`);
    await tx.execute(sql`INSERT INTO inventory_consumptions
      (tenant_id, station_id, ticket_id, inventory_item_id, quantity_milli_deducted, cost_fcfa)
      VALUES (${tenant}, ${station}, ${ticketId}, ${item.itemId}, ${item.quantityMl},
        ${Math.round(item.quantityMl * item.costFCFA / 1000)})`);
  }
}
