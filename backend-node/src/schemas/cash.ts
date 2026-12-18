import { z } from 'zod';

const cashScopeSchema = z.object({
  tenantId: z.string().min(1).optional(),
  stationId: z.string().min(1).optional(),
});

const denominationsSchema = z.object({
  b10000: z.number().int().nonnegative().optional(),
  b5000: z.number().int().nonnegative().optional(),
  b2000: z.number().int().nonnegative().optional(),
  b1000: z.number().int().nonnegative().optional(),
  b500: z.number().int().nonnegative().optional(),
  coins: z.number().int().nonnegative().optional(),
});

export const cashOpenSchema = cashScopeSchema.extend({
  openingFloatFCFA: z.number().int().positive(),
});

export const cashPaymentSchema = cashScopeSchema.extend({
  ticketId: z.string().min(1),
  cashReceivedFCFA: z.number().int().nonnegative(),
});

export const cashRefundSchema = cashScopeSchema.extend({
  parentEntryId: z.string().min(1),
  amountFCFA: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
});

export const cashExpenseSchema = cashScopeSchema.extend({
  category: z.enum([
    'PRODUITS',
    'CARBURANT_GROUPE',
    'EAU_SODECI',
    'AVANCE_LAVEUR',
    'DIVERS',
  ]),
  description: z.string().trim().min(1).max(500),
  amountFCFA: z.number().int().positive(),
  washerId: z.string().min(1).optional(),
});

export const cashPayoutItemSchema = z.object({
  washerId: z.string().min(1),
  commissionSettledFCFA: z.number().int().nonnegative(),
  tipFromDrawerFCFA: z.number().int().nonnegative(),
  label: z.string().trim().max(200).optional(),
});

export const cashPayoutsSchema = cashScopeSchema.extend({
  payouts: z.array(cashPayoutItemSchema).min(1),
  note: z.string().trim().max(500).optional(),
});

export const cashCloseSchema = cashScopeSchema.extend({
  countedCashFCFA: z.number().int().nonnegative(),
  denominations: denominationsSchema.optional(),
});

const queryBooleanSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

export const cashHistoryQuerySchema = z.object({
  stationId: z.string().min(1),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['ALL', 'CLOTUREE', 'OUVERTE']).optional(),
  onlyVariance: queryBooleanSchema.optional(),
});

export type CashOpenInput = z.infer<typeof cashOpenSchema>;
export type CashPaymentInput = z.infer<typeof cashPaymentSchema>;
export type CashRefundInput = z.infer<typeof cashRefundSchema>;
export type CashExpenseInput = z.infer<typeof cashExpenseSchema>;
export type CashPayoutsInput = z.infer<typeof cashPayoutsSchema>;
export type CashCloseInput = z.infer<typeof cashCloseSchema>;
export type CashHistoryQueryInput = z.infer<typeof cashHistoryQuerySchema>;