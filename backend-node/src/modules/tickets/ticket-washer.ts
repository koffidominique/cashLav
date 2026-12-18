import { sql, type SQL } from 'drizzle-orm';

interface Executor { execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>; }

/** Lock order is ticket (if existing), bay, washer, then inventory. */
export async function reserveWasher(tx: Executor, tenant: string, station: string, id: string): Promise<boolean> {
  const result = await tx.execute(sql`SELECT id FROM washers WHERE id::text = ${id} AND tenant_id = ${tenant}
    AND station_id = ${station} AND status = 'DISPONIBLE' FOR UPDATE`);
  return result.rows.length === 1;
}
export async function occupyWasher(tx: Executor, tenant: string, station: string, id: string): Promise<void> {
  await tx.execute(sql`UPDATE washers SET status = 'EN_POSTE', updated_at = now()
    WHERE id::text = ${id} AND tenant_id = ${tenant} AND station_id = ${station}`);
}
