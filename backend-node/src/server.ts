import type { Pool } from "pg";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.js";
import { createDatabase } from "./config/database.js";
import { parseEnv } from "./config/env.js";
import { createNeonTokenVerifier } from "./modules/auth/token-verifier.js";
import { createTokenRevocation } from "./modules/auth/token-revocation.js";
import { PostgresMembershipRepository } from "./modules/auth/membership-repository.js";
import { NeonAuthClient } from "./modules/auth/neon-auth-client.js";

async function main(): Promise<void> {
  let pool: Pool | undefined;
  let app: FastifyInstance | undefined;
  try {
    const config = parseEnv();
    const tokenVerifier = createNeonTokenVerifier(config);
    const neonAuthClient = new NeonAuthClient(config);
    const database = createDatabase(config);
    const tokenRevocation = createTokenRevocation(database.db);
    pool = database.pool;
    app = await buildApp({
      config,
      database: { health: database.health, db: database.db },
      tokenVerifier,
      tokenRevocation,
      memberships: new PostgresMembershipRepository(database.executor),
      neonAuthClient,
      ticketsWritesEnabled: config.TICKETS_WRITES_ENABLED,
    });

    let shuttingDown = false;
    const shutdown = async (signal: string): Promise<void> => {
      if (shuttingDown) return;
      shuttingDown = true;
      app?.log.info({ signal }, "Shutting down");
      await app?.close();
      await pool?.end();
    };
    process.once(
      "SIGINT",
      () =>
        void shutdown("SIGINT").then(() => {
          process.exitCode = 0;
        }),
    );
    process.once(
      "SIGTERM",
      () =>
        void shutdown("SIGTERM").then(() => {
          process.exitCode = 0;
        }),
    );

    await app.listen({ port: config.PORT, host: config.HOST });
  } catch (error) {
    const detail =
      error instanceof Error
        ? error.message.replace(
            /postgres(?:ql)?:\/\/[^\s]+/gi,
            "[redacted database URL]",
          )
        : "unknown startup error";
    if (app) app.log.error({ detail }, "Backend startup failed.");
    else console.error(`Backend startup failed: ${detail}`);
    if (pool) await pool.end().catch(() => undefined);
    process.exitCode = 1;
  }
}

void main();
