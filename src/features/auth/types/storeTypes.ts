import type { SessionContext } from '../../../lib/api.ts';
import type { UserRole } from '../../../types/erp.ts';

export type NavTab =
  | 'dashboard'
  | 'bays'
  | 'cash'
  | 'washers'
  | 'planning'
  | 'inventory'
  | 'clients'
  | 'settings'
  | 'superadmin';

export interface VerifiedIdentity {
  userId: string;
  tenantId: string;
  stationId: string;
  role: UserRole;
  verifiedEmail: string;
  isEmailVerified: boolean;
}

export const INITIAL_SESSION_CTX: SessionContext = {
  tenantId: '',
  stationId: '',
  actorRole: 'TENANT_ADMIN',
  actorEmail: '',
};

export const INITIAL_VERIFIED_IDENTITY: VerifiedIdentity = {
  userId: '',
  tenantId: '',
  stationId: '',
  role: 'TENANT_ADMIN',
  verifiedEmail: '',
  isEmailVerified: false,
};
