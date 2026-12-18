export type VehicleCategory = 'BERLINE' | 'SUV_4X4' | 'PICKUP' | 'MOTO' | 'MINICAR';

export type TicketStatus =
  | 'EN_ATTENTE'
  | 'EN_LAVAGE'
  | 'FINITION'
  | 'PRET_A_ENCAISSER'
  | 'PAYE_ESPECES'
  | 'ANNULE';

export type BayStatus = 'LIBRE' | 'OCCUPEE' | 'MAINTENANCE';
export type WasherStatus = 'DISPONIBLE' | 'EN_POSTE' | 'REPOS';
export type WashOrderStatus =
  | 'EN_ATTENTE'
  | 'EN_COURS'
  | 'TERMINE'
  | 'ANNULE';

export type ExpenseCategory =
  | 'PRODUITS'
  | 'CARBURANT_GROUPE'
  | 'EAU_SODECI'
  | 'AVANCE_LAVEUR'
  | 'DIVERS';

export type UserRole =
  | 'SUPERADMIN'
  | 'OWNER'
  | 'MANAGER'
  | 'TENANT_ADMIN'
  | 'STATION_MANAGER'
  | 'CASHIER';

export type PlanCode = 'STARTER' | 'PRO' | 'BUSINESS' | 'ENTERPRISE';
export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'TRIAL';

export interface SessionContext {
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
  actorEmail: string;
}

export interface PlanEntitlements {
  maxStations: number;
  maxUsers: number;
  allowCrossStationAnalytics: boolean;
  allowInventoryModule: boolean;
  allowLoyaltyCRM: boolean;
  allowCompensatingRefunds: boolean;
}

export interface SubscriptionPlanConfig {
  code: PlanCode;
  name: string;
  description: string;
  monthlyPriceFCFA: number;
  entitlements: PlanEntitlements;
  updatedAt: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  planCode: PlanCode;
  status: TenantStatus;
  ownerEmail: string;
  subscriptionEndsAt: string;
  createdAt: string;
  /** Nom d'application personnalisé par le propriétaire (blanc-marque). */
  appName?: string;
  /** Logo personnalisé (data URL) choisi par le propriétaire. */
  appLogo?: string;
}

export interface SubscriptionPayment {
  id: string;
  tenantId: string;
  planCode: PlanCode;
  amountFCFA: number;
  periodLabel: string;
  reference: string;
  recordedBy: string;
  paidAt: string;
}

export interface Station {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  commune: string;
  phone?: string;
  receiptFooter?: string;
  defaultOpeningFloatFCFA?: number;
  isActive: boolean;
  createdAt: string;
}

export interface WashBay {
  id: string;
  tenantId: string;
  stationId: string;
  name: string;
  bayType: string;
  status: BayStatus;
  currentTicketId?: string;
}

export interface ServicePackage {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  commissionRatePercent: number; // integer percent, e.g. 30 for 30%
  pricesFCFA: Record<VehicleCategory, number>;
  shampooMl: number;
  waxMl: number;
  rimCleanerMl: number;
}

export interface ExtraOption {
  id: string;
  name: string;
  priceFCFA: number;
}

export type WasherTeamRole = 'LAVEUR' | 'CHEF_EQUIPE';
export type WasherRotationGroup = 'EQUIPE_A' | 'EQUIPE_B' | 'POLYVALENT';

export interface Washer {
  id: string;
  tenantId: string;
  stationId: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: WasherStatus;
  teamRole?: WasherTeamRole;
  rotationGroup?: WasherRotationGroup;
}

export interface Member {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: string;
  createdAt: string;
}

export interface Permission {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
}

export interface Role {
  id: string;
  name: string;
  slug: string;
  isSystem: boolean;
  description: string;
  createdAt: string;
}

export interface MemberPermission {
  slug: string;
  allowed: boolean;
}

export interface BusinessVehicleCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
}

export interface Service {
  id: string;
  categoryId?: string;
  categoryName?: string;
  name: string;
  description: string;
  durationMinutes: number;
  commissionRate: number;
  shampooMl: number;
  waxMl: number;
  rimCleanerMl: number;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
}

export interface AdminPlan {
  code: PlanCode;
  name: string;
  description: string;
  monthlyPriceFCFA: number;
  entitlements: PlanEntitlements;
  updatedAt: string;
}

export interface SubscriptionInfo {
  id: string;
  tenantId: string;
  planCode: PlanCode;
  status: string;
  startsAt: string;
  endsAt: string;
  updatedAt: string;
}
