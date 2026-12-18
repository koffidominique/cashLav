import type {
  ExtraOption,
  PlanCode,
  ServicePackage,
  Station,
  SubscriptionPayment,
  SubscriptionPlanConfig,
  Tenant,
  TenantStatus,
  VehicleCategory,
  WashBay,
  Washer,
} from './core.ts';
import type { CashLedgerEntry, CashSession } from './cash.ts';
import type {
  AuditLogEntry,
  CustomerLoyalty,
  InventoryConsumption,
  InventoryItem,
  SmsGatewayConfig,
  SmsMessageLog,
  StaffLeaveRequest,
  WashTicket,
  WeeklyShiftAssignment,
} from './operations.ts';

export interface AnalyticsOverview {
  scope: 'station' | 'tenant';
  period: 'today' | '7d' | '30d';
  stationId?: string;
  generatedAt: string;
  kpis: {
    generatedRevenueFCFA: number;
    cashCollectedFCFA: number;
    refundedFCFA: number;
    expensesFCFA: number;
    netCashResultFCFA: number;
    washerCommissionsFCFA: number;
    consumablesCostFCFA: number;
    estimatedMarginFCFA: number;
    paidTicketsCount: number;
    avgTicketFCFA: number;
    activeBaysCount: number;
    totalBaysCount: number;
    waitingQueueCount: number;
    readyToPayCount: number;
    openDrawerTheoreticalFCFA: number | null;
  };
  series: Array<{
    label: string;
    cashInFCFA: number;
    refundsFCFA: number;
    expensesFCFA: number;
    washCount: number;
  }>;
  dailyRevenueSeries: Array<{
    dateISO: string;
    label: string;
    fullDate: string;
    grossRevenueFCFA: number;
    cashInFCFA: number;
    expensesFCFA: number;
    refundsFCFA: number;
    netRevenueFCFA: number;
    washCount: number;
    avgTicketFCFA: number;
  }>;
  categoryMix: Array<{
    category: VehicleCategory;
    label: string;
    count: number;
    revenueFCFA: number;
    sharePercent: number;
  }>;
  washerLeaderboard: Array<{
    washerId: string;
    fullName: string;
    stationName: string;
    washCount: number;
    generatedRevenueFCFA: number;
    commissionsFCFA: number;
    advancesFCFA: number;
    netPayableFCFA: number;
  }>;
  stationComparison: Array<{
    stationId: string;
    stationName: string;
    commune: string;
    washCount: number;
    cashInFCFA: number;
    refundsFCFA: number;
    expensesFCFA: number;
    netCashFCFA: number;
    activeBays: number;
    totalBays: number;
    drawerBalanceFCFA: number | null;
    cashSessionOpen: boolean;
  }>;
}

export interface ERPState {
  plans: SubscriptionPlanConfig[];
  tenants: Tenant[];
  subscriptionPayments: SubscriptionPayment[];
  stations: Station[];
  bays: WashBay[];
  packages: ServicePackage[];
  options: ExtraOption[];
  washers: Washer[];
  tickets: WashTicket[];
  cashSessions: CashSession[];
  cashLedger: CashLedgerEntry[];
  inventory: InventoryItem[];
  inventoryConsumptions: InventoryConsumption[];
  customers: CustomerLoyalty[];
  auditLogs: AuditLogEntry[];
  smsConfigs: SmsGatewayConfig[];
  smsLogs: SmsMessageLog[];
  weeklyShifts: WeeklyShiftAssignment[];
  leaveRequests: StaffLeaveRequest[];
  idempotencyCache: Record<string, { endpoint: string; createdAt: string; response: unknown }>;
}

export type WorkspaceDomain = 'tickets' | 'catalog' | 'washers' | 'cash' | 'inventory' | 'planning' | 'sms' | 'customers';
export interface WorkspaceAccess { version: 1; redacted: WorkspaceDomain[]; stationsComplete: boolean; }
export interface WorkspaceSnapshot {
  /** Missing domains have placeholder arrays and must not be interpreted as empty. */
  access?: WorkspaceAccess;
  tenant: Tenant;
  plan: SubscriptionPlanConfig;
  stations: Station[];
  activeStationId: string;
  bays: WashBay[];
  packages: ServicePackage[];
  options: ExtraOption[];
  washers: Washer[];
  tickets: WashTicket[];
  cashSessions: CashSession[];
  cashLedger: CashLedgerEntry[];
  inventory: InventoryItem[];
  customers: CustomerLoyalty[];
  smsConfig: SmsGatewayConfig | null;
  smsLogs: SmsMessageLog[];
  weeklyShifts: WeeklyShiftAssignment[];
  leaveRequests: StaffLeaveRequest[];
}

export interface SuperAdminOverview {
  plans: SubscriptionPlanConfig[];
  tenants: Array<
    Tenant & {
      stationCount: number;
      monthlyCashCollectedFCFA: number;
      totalTicketsCount: number;
    }
  >;
  stations: Station[];
  subscriptionPayments: SubscriptionPayment[];
  auditLogs: AuditLogEntry[];
}

export interface SubscriptionRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  planCode: PlanCode;
  amountFCFA: number;
  periodLabel: string;
  reference: string;
  status: string;
  requestedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  createdBy: string;
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
}

export type SupportTicketCategory =
  | 'CONNEXION'
  | 'CAISSE'
  | 'COMMANDES'
  | 'STOCKS'
  | 'PLANNING'
  | 'ABONNEMENT'
  | 'TECHNIQUE'
  | 'EVOLUTION';

export type SupportTicketPriority = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';

export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_CLIENT'
  | 'RESOLVED'
  | 'CLOSED';

export interface SuperAdminTenant {
  id: string;
  name: string;
  slug: string;
  planCode: PlanCode;
  status: TenantStatus;
  ownerEmail: string;
  createdAt: string;
  stationCount: number;
  monthlyCashCollectedFCFA: number;
  totalTicketsCount: number;
}
