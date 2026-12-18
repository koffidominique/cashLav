import { sql, type SQL } from 'drizzle-orm';

interface Executor { execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>; }

export type LoyaltyState = 'enabled' | 'disabled' | 'unknown';

/**
 * Reads the plan entitlement that gates loyalty pricing and CRM writes.
 * A missing plan row or a malformed entitlement map fails closed as
 * `unknown` so no ticket is ever quoted with an unverified loyalty rule.
 */
export async function loyaltyState(tx: Executor, tenantId: string): Promise<LoyaltyState> {
  const result = await tx.execute(sql`SELECT p.entitlements FROM tenants t
    JOIN subscription_plans p ON p.code = t.plan_code WHERE t.id = ${tenantId} FOR SHARE OF t, p`);
  const entitlements = result.rows[0]?.entitlements as Record<string, unknown> | undefined;
  if (!entitlements || typeof entitlements.allowLoyaltyCRM !== 'boolean') return 'unknown';
  return entitlements.allowLoyaltyCRM ? 'enabled' : 'disabled';
}
