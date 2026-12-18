import type { CashLedgerEntry, CashSession } from '../../src/types/erp.ts';

export function createSeedCashSessions(
  tenantId: string,
  staCocody: string,
  staMarcory: string,
  hoursAgo: (h: number) => string,
): CashSession[] {
  return [
    {
      id: 'cs_coc_open',
      tenantId,
      stationId: staCocody,
      openedAt: hoursAgo(5),
      openingFloatFCFA: 50000,
      totalCashInFCFA: 9000,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: 59000,
      openedBy: 'owner@ivoirewash.ci',
      status: 'OUVERTE',
    },
    {
      id: 'cs_mar_open',
      tenantId,
      stationId: staMarcory,
      openedAt: hoursAgo(5),
      openingFloatFCFA: 40000,
      totalCashInFCFA: 7000,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: 47000,
      openedBy: 'owner@ivoirewash.ci',
      status: 'OUVERTE',
    },
  ];
}

export function createSeedCashLedger(
  tenantId: string,
  staCocody: string,
  staMarcory: string,
  hoursAgo: (h: number) => string,
): CashLedgerEntry[] {
  return [
    {
      id: 'led_coc_float', tenantId, stationId: staCocody, sessionId: 'cs_coc_open',
      entryType: 'OPENING_FLOAT', direction: 'IN', amountFCFA: 50000, cashReceivedFCFA: 50000, changeReturnedFCFA: 0,
      reason: 'Fond de caisse d’ouverture', idempotencyKey: 'seed-float-coc', operatorName: 'owner@ivoirewash.ci', createdAt: hoursAgo(5),
    },
    {
      id: 'led_coc_pay1', tenantId, stationId: staCocody, sessionId: 'cs_coc_open', ticketId: 'tkt_coc_1',
      entryType: 'PAYMENT_IN', direction: 'IN', amountFCFA: 9000, cashReceivedFCFA: 10000, changeReturnedFCFA: 1000,
      reason: 'Encaissement ticket COC-001 (AA-452-CI)', idempotencyKey: 'seed-pay-coc-1', operatorName: 'owner@ivoirewash.ci', createdAt: hoursAgo(3),
    },
    {
      id: 'led_mar_float', tenantId, stationId: staMarcory, sessionId: 'cs_mar_open',
      entryType: 'OPENING_FLOAT', direction: 'IN', amountFCFA: 40000, cashReceivedFCFA: 40000, changeReturnedFCFA: 0,
      reason: 'Fond de caisse d’ouverture', idempotencyKey: 'seed-float-mar', operatorName: 'owner@ivoirewash.ci', createdAt: hoursAgo(5),
    },
    {
      id: 'led_mar_pay1', tenantId, stationId: staMarcory, sessionId: 'cs_mar_open', ticketId: 'tkt_mar_1',
      entryType: 'PAYMENT_IN', direction: 'IN', amountFCFA: 7000, cashReceivedFCFA: 10000, changeReturnedFCFA: 3000,
      reason: 'Encaissement ticket MAR-001 (JK-901-CI)', idempotencyKey: 'seed-pay-mar-1', operatorName: 'owner@ivoirewash.ci', createdAt: hoursAgo(1.5),
    },
  ];
}
