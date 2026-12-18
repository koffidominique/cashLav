import type { Request } from 'express';
import type {
  BusinessVehicleCategory,
  Customer,
  ERPState,
  Role,
  Service,
  SupportTicket,
  SubscriptionRequest,
  UserRole,
  Vehicle,
  WorkspaceSnapshot,
} from '../../src/types/erp.ts';

export interface AuthUserRecord {
  id: string;
  email: string;
  password: string;
  fullName: string;
  tenantId: string;
  stationId: string;
  role: UserRole;
  status: string;
  createdAt: string;
}

export interface TokenSessionRecord {
  accessToken: string;
  refreshToken: string;
  userId: string;
  expiresAt: number;
}

export interface SessionCtx {
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
  actorEmail: string;
  userId: string;
}

export interface ErpRuntimeContext {
  state: ERPState;
  users: Map<string, AuthUserRecord>;
  tokens: Map<string, TokenSessionRecord>;
  pendingUsers: Map<string, { email: string; password: string; fullName: string; userId: string }>;
  memberOverrides: Map<string, Record<string, boolean>>;
  roles: Role[];
  vehicleCategories: Map<string, BusinessVehicleCategory[]>;
  catalogServices: Map<string, Service[]>;
  crmCustomers: Map<string, Customer[]>;
  crmVehicles: Map<string, Vehicle[]>;
  subscriptionRequests: SubscriptionRequest[];
  supportTickets: SupportTicket[];
  ticketInventoryDeducted: Set<string>;
  ticketSmsSent: Set<string>;
  uid: (prefix: string) => string;
  todayISO: () => string;
  resolveSessionFromRequest: (req: Request) => SessionCtx;
  buildWorkspace: (tenantId: string, preferredStationId?: string) => WorkspaceSnapshot;
  broadcastTenantEvent: (tenantId: string) => void;
  appendAudit: (
    tenantId: string,
    stationId: string | undefined,
    actorEmail: string,
    actorRole: UserRole,
    action: string,
    details: string,
  ) => void;
  checkIdempotency: (key: string | undefined) => unknown | null;
  saveIdempotency: (key: string | undefined, endpoint: string, response: unknown) => void;
}
