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

export type ExpenseCategory =
  | 'PRODUITS'
  | 'CARBURANT_GROUPE'
  | 'EAU_SODECI'
  | 'AVANCE_LAVEUR'
  | 'DIVERS';

export type UserRole =
  | 'SUPERADMIN'
  | 'TENANT_ADMIN'
  | 'STATION_MANAGER'
  | 'CASHIER';

export type PlanCode = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';
export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'TRIAL';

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

export interface Washer {
  id: string;
  tenantId: string;
  stationId: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: WasherStatus;
}

export interface WashTicket {
  id: string;
  tenantId: string;
  stationId: string;
  ticketNumber: string;
  licensePlate: string;
  vehicleModel: string;
  category: VehicleCategory;
  clientName: string;
  clientPhone: string;
  packageId: string;
  packageName: string;
  extraOptions: string[];
  bayId?: string;
  washerId?: string;
  status: TicketStatus;
  basePriceFCFA: number;
  optionsPriceFCFA: number;
  discountFCFA: number;
  totalFCFA: number;
  isLoyaltyFree: boolean;
  washerCommissionFCFA: number;
  idempotencyKey?: string;
  createdAt: string;
  startedAt?: string;
  paidAt?: string;
  cancelReason?: string;
}

export type LedgerEntryType =
  | 'OPENING_FLOAT'
  | 'PAYMENT_IN'
  | 'EXPENSE_OUT'
  | 'REFUND_OUT'
  | 'COMPENSATION_ADJUSTMENT';

export interface CashLedgerEntry {
  id: string;
  tenantId: string;
  stationId: string;
  sessionId: string;
  ticketId?: string;
  expenseCategory?: ExpenseCategory;
  washerId?: string;
  entryType: LedgerEntryType;
  direction: 'IN' | 'OUT';
  amountFCFA: number; // strictly positive integer XOF
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  reason: string;
  parentEntryId?: string;
  idempotencyKey: string;
  operatorName: string;
  createdAt: string;
}

export interface CashDenominationCount {
  b10000: number;
  b5000: number;
  b2000: number;
  b1000: number;
  b500: number;
  coins: number;
}

export interface CashSession {
  id: string;
  tenantId: string;
  stationId: string;
  openedAt: string;
  closedAt?: string;
  openingFloatFCFA: number;
  totalCashInFCFA: number;
  totalCashOutFCFA: number;
  totalRefundsFCFA: number;
  expectedCashFCFA: number;
  countedCashFCFA?: number;
  denominations?: CashDenominationCount;
  varianceFCFA?: number;
  openedBy: string;
  closedBy?: string;
  status: 'OUVERTE' | 'CLOTUREE';
}

export interface InventoryItem {
  id: string;
  tenantId: string;
  stationId: string;
  sku: string;
  name: string;
  unit: string;
  quantityMilli: number; // integer milli-units (e.g. 14200 mL = 14.2 L)
  minThresholdMilli: number;
  unitCostFCFA: number; // FCFA per 1 unit (e.g. per Liter or unit)
  updatedAt: string;
}

export interface InventoryConsumption {
  id: string;
  tenantId: string;
  stationId: string;
  ticketId: string;
  inventoryItemId: string;
  quantityMilliDeducted: number;
  costFCFA: number;
  createdAt: string;
}

export interface CustomerLoyalty {
  tenantId: string;
  licensePlate: string;
  clientName: string;
  clientPhone: string;
  vehicleModel: string;
  category: VehicleCategory;
  washCount: number;
  totalSpentFCFA: number;
  lastVisitAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId?: string;
  stationId?: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  details: string;
  createdAt: string;
}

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
  idempotencyCache: Record<string, { endpoint: string; createdAt: string; response: unknown }>;
}

export interface WorkspaceSnapshot {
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

export const VEHICLE_CATEGORY_LABELS: Record<VehicleCategory, string> = {
  BERLINE: 'Berline',
  SUV_4X4: 'SUV / 4x4',
  PICKUP: 'Pick-Up',
  MOTO: 'Moto / Tricycle',
  MINICAR: 'Minicar / Transport',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  EN_ATTENTE: 'En attente',
  EN_LAVAGE: 'En lavage',
  FINITION: 'Finition & Séchage',
  PRET_A_ENCAISSER: 'À encaisser',
  PAYE_ESPECES: 'Payé espèces',
  ANNULE: 'Annulé',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  PRODUITS: 'Produits & Consommables',
  CARBURANT_GROUPE: 'Carburant Groupe',
  EAU_SODECI: 'Eau / SODECI',
  AVANCE_LAVEUR: 'Avance Laveur',
  DIVERS: 'Autres charges',
};

export function formatFCFA(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

export function formatInventoryQty(milli: number, unit: string): string {
  if (unit === 'L') {
    return `${(milli / 1000).toFixed(1)} L`;
  }
  return `${Math.round(milli / 1000)} ${unit}`;
}
