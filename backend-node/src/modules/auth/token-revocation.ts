import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

export interface TokenRevocationDb {
  execute(statement: SQL): Promise<{ rows: Record<string, unknown>[] }>;
}

export interface TokenRevocation {
  isRevoked(token: string, expiresAt: number): Promise<boolean>;
  revoke(token: string, expiresAt: number): Promise<void>;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Revokes Neon access tokens until their natural expiry. Neon JWTs are
 * stateless and carry no jti, so the full token hash is stored instead. */
export function createTokenRevocation(db: TokenRevocationDb): TokenRevocation {
  return {
    async isRevoked(token, expiresAt) {
      if (!Number.isFinite(expiresAt) || expiresAt * 1000 <= Date.now()) return true;
      const { rows } = await db.execute(sql`
        SELECT 1
          FROM revoked_access_tokens
         WHERE token_hash = ${hashToken(token)}
           AND expires_at > NOW()
         LIMIT 1`);
      return rows.length > 0;
    },
    async revoke(token, expiresAt) {
      await db.execute(sql`
        INSERT INTO revoked_access_tokens (token_hash, expires_at)
        VALUES (${hashToken(token)}, to_timestamp(${expiresAt}))
        ON CONFLICT (token_hash) DO NOTHING`);
      await db.execute(sql`DELETE FROM revoked_access_tokens WHERE expires_at <= NOW()`);
    },
  };
}