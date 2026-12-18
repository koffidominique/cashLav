import type { Database } from './config/database.js';
import type { AppConfig } from './config/env.js';
import { TicketTransitionService } from './modules/tickets/ticket-transition.js';
import { WorkspaceService } from './modules/workspace/workspace-service.js';
import { OnboardingProvisioner } from './modules/auth/onboarding-provisioner.js';
import { AuthService } from './modules/auth/auth-service.js';
import type { MembershipResolver } from './modules/auth/membership-repository.js';
import type { NeonAuthClient } from './modules/auth/neon-auth-client.js';
import type { TokenVerifier } from './modules/auth/token-verifier.js';
import { AnalyticsService } from './modules/analytics/analytics-service.js';
import { CashService } from './modules/cash/cash-service.js';
import { TicketsService as TicketsReadService } from './modules/tickets/tickets-service.js';
import { TicketsService as TicketsWriteService } from './modules/tickets/tickets-service-tx.js';
import { AnalyticsRepository } from './repositories/analytics-repository.js';
import { StationsRepository } from './repositories/stations-repository.js';
import { TicketsRepository } from './repositories/tickets-repository.js';

export interface AppDependencies {
  config: Pick<AppConfig, 'NODE_ENV' | 'LOG_LEVEL' | 'FRONTEND_URL' | 'NEON_AUTH_BASE_URL'>;
  database: {
    health: { ping(): Promise<void> };
    db?: Database | null;
  };
  tokenVerifier: TokenVerifier;
  memberships: MembershipResolver;
  neonAuthClient: NeonAuthClient;
  logger?: boolean;
  ticketsWritesEnabled?: boolean;
}

export interface Container {
  readonly ticketTransitionService: TicketTransitionService | null;
  readonly workspaceService: WorkspaceService | null;
  readonly authService: AuthService;
  readonly memberships: MembershipResolver;
  readonly databaseAvailable: boolean;
  readonly db: Database | null;
  readonly ticketsWritesEnabled: boolean;
  readonly analyticsService: AnalyticsService | null;
  readonly ticketsReadService: TicketsReadService | null;
  readonly ticketsWriteService: TicketsWriteService | null;
  readonly stationsRepository: StationsRepository | null;
  readonly cashService: CashService | null;
}

/**
 * Wires repositories to services once. Business services are only constructed
 * when a Drizzle database is available; routes without one return 503
 * DATABASE_UNAVAILABLE instead of silently operating on a stub.
 */
export function buildContainer(dependencies: AppDependencies): Container {
  const db = dependencies.database.db ?? null;

  const base: Omit<Container, 'analyticsService' | 'ticketsReadService' | 'ticketsWriteService' | 'stationsRepository' | 'cashService' | 'workspaceService' | 'ticketTransitionService'> = {
    authService: new AuthService(dependencies.neonAuthClient, dependencies.tokenVerifier, dependencies.memberships, db ? new OnboardingProvisioner(db) : null),
    memberships: dependencies.memberships,
    databaseAvailable: db !== null,
    db,
    ticketsWritesEnabled: dependencies.ticketsWritesEnabled ?? false,
  };

  if (!db) {
    return {
      ...base,
      workspaceService: null,
      ticketTransitionService: null,
      analyticsService: null,
      ticketsReadService: null,
      ticketsWriteService: null,
      stationsRepository: null,
      cashService: null,
    };
  }

  return {
    ...base,
    workspaceService: new WorkspaceService(db),
    ticketTransitionService: new TicketTransitionService(db),
    analyticsService: new AnalyticsService(db, new AnalyticsRepository(db)),
    ticketsReadService: new TicketsReadService(new TicketsRepository(db)),
    ticketsWriteService: new TicketsWriteService(db),
    stationsRepository: new StationsRepository(db),
    cashService: new CashService(db),
  };
}