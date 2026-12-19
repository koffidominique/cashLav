export type SuperadminPlanCode = "STARTER" | "PRO" | "ENTERPRISE";

export interface PlanEntitlementPatch {
  maxStations?: number;
  maxWashers?: number;
  maxManagers?: number;
  allowCrossStationAnalytics?: boolean;
  allowInventoryModule?: boolean;
  allowLoyaltyCRM?: boolean;
  allowCompensatingRefunds?: boolean;
  allowAdvancedPlanning?: boolean;
  allowAdvancedReports?: boolean;
  allowExportCSV?: boolean;
  allowExportPDF?: boolean;
  allowPrioritySupport?: boolean;
  allowAdvancedCash?: boolean;
  allowMultiStationComparison?: boolean;
  allowAdvancedAnalytics?: boolean;
  maxHistoryDaysCash?: number;
  maxHistoryDaysTickets?: number;
}

export interface TenantPlanOverride {
  tenantId: string;
  overrideData: Record<string, unknown>;
  expiresAt: string | null;
}

export interface PlanModificationResult {
  ok: boolean;
  code: SuperadminPlanCode;
  entitlements: Record<string, unknown>;
}

export interface TenantOverrideResult {
  ok: boolean;
  tenantId: string;
}

export interface EffectiveEntitlementsResult {
  tenantId: string;
  entitlements: Record<string, unknown>;
}

export interface SuperAdminError {
  error: string;
  code: string;
  requestId: string;
}
