import { z } from 'zod';

export const superadminPlanParamsSchema = z.object({
  code: z.enum(['STARTER', 'PRO', 'ENTERPRISE']),
});

export type SuperadminPlanParams = z.infer<typeof superadminPlanParamsSchema>;

export const superadminPlanEntitlementsBodySchema = z.object({
  maxStations: z.number().int().nonnegative().optional(),
  maxWashers: z.number().int().nonnegative().optional(),
  maxManagers: z.number().int().nonnegative().optional(),
  allowCrossStationAnalytics: z.boolean().optional(),
  allowInventoryModule: z.boolean().optional(),
  allowLoyaltyCRM: z.boolean().optional(),
  allowCompensatingRefunds: z.boolean().optional(),
  allowAdvancedPlanning: z.boolean().optional(),
  allowAdvancedReports: z.boolean().optional(),
  allowExportCSV: z.boolean().optional(),
  allowExportPDF: z.boolean().optional(),
  allowPrioritySupport: z.boolean().optional(),
  allowAdvancedCash: z.boolean().optional(),
  allowMultiStationComparison: z.boolean().optional(),
  allowAdvancedAnalytics: z.boolean().optional(),
  maxHistoryDaysCash: z.number().int().nonnegative().optional(),
  maxHistoryDaysTickets: z.number().int().nonnegative().optional(),
});

export type SuperadminPlanEntitlementsBody = z.infer<
  typeof superadminPlanEntitlementsBodySchema
>;

export const superadminTenantOverrideParamsSchema = z.object({
  id: z.string().uuid(),
});

export type SuperadminTenantOverrideParams = z.infer<
  typeof superadminTenantOverrideParamsSchema
>;

export const superadminTenantOverrideBodySchema = z.object({
  override_data: z.record(z.string(), z.unknown()),
  expires_at: z.string().datetime().optional().nullable(),
});

export type SuperadminTenantOverrideBody = z.infer<
  typeof superadminTenantOverrideBodySchema
>;
