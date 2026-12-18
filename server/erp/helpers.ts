import type { CashSession, SmsMessageLog, WashTicket } from '../../src/types/erp.ts';
import type { ErpRuntimeContext } from './types.ts';

export function findOpenSession(
  ctx: ErpRuntimeContext,
  tenantId: string,
  stationId: string,
): CashSession | undefined {
  return ctx.state.cashSessions.find(
    (cs) => cs.tenantId === tenantId && cs.stationId === stationId && cs.status === 'OUVERTE',
  );
}

export function recomputeCashSession(ctx: ErpRuntimeContext, session: CashSession): void {
  const entries = ctx.state.cashLedger.filter((l) => l.sessionId === session.id);
  const totalIn = entries.filter((l) => l.entryType === 'PAYMENT_IN').reduce((s, l) => s + l.amountFCFA, 0);
  const totalOut = entries.filter((l) => l.entryType === 'EXPENSE_OUT').reduce((s, l) => s + l.amountFCFA, 0);
  const totalRefunds = entries.filter((l) => l.entryType === 'REFUND_OUT').reduce((s, l) => s + l.amountFCFA, 0);
  session.totalCashInFCFA = totalIn;
  session.totalCashOutFCFA = totalOut;
  session.totalRefundsFCFA = totalRefunds;
  session.expectedCashFCFA = session.openingFloatFCFA + totalIn - totalOut - totalRefunds;
}

function detectCarrier(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.includes('07')) return 'Orange CI';
  if (digits.includes('05')) return 'MTN CI';
  if (digits.includes('01')) return 'Moov Africa CI';
  return 'Réseau CI';
}

export function triggerSms(
  ctx: ErpRuntimeContext,
  tenantId: string,
  stationId: string,
  triggeredBy: string,
  triggerType: SmsMessageLog['triggerType'],
  opts: { ticket?: WashTicket; recipientPhone?: string; clientName?: string; customMessage?: string },
): SmsMessageLog {
  const ws = ctx.buildWorkspace(tenantId, stationId);
  const st = ws.stations.find((s) => s.id === stationId);
  const cfg = ws.smsConfig;
  if (!cfg) throw new Error('Configuration SMS introuvable pour ce tenant.');
  const clientName = opts.clientName || opts.ticket?.clientName || 'Client';
  const recipientPhone = opts.recipientPhone || opts.ticket?.clientPhone || '+225 07 00 00 00 00';
  const messageBody =
    opts.customMessage ||
    cfg.templateText
      .replace('{client}', clientName)
      .replace('{modele}', opts.ticket?.vehicleModel ?? 'Véhicule')
      .replace('{plaque}', opts.ticket?.licensePlate ?? '')
      .replace('{station}', st?.name ?? 'Station')
      .replace('{ticket}', opts.ticket?.ticketNumber ?? 'TEST')
      .replace('{montant}', String(opts.ticket?.totalFCFA ?? 0));
  const failed = Math.random() * 100 < cfg.simulateFailureRatePercent;
  const log: SmsMessageLog = {
    id: ctx.uid('sms'),
    tenantId,
    stationId,
    ticketId: opts.ticket?.id,
    ticketNumber: opts.ticket?.ticketNumber,
    licensePlate: opts.ticket?.licensePlate,
    clientName,
    recipientPhone,
    carrierLabel: detectCarrier(recipientPhone),
    provider: cfg.provider,
    senderId: cfg.senderId,
    messageBody,
    triggerType,
    status: failed ? 'FAILED' : 'DELIVERED',
    gatewayMessageId: `gw-${Date.now()}`,
    deliveryReceiptCode: failed ? 'UNDELIV' : 'DELIVRD',
    latencyMs: 140 + Math.floor(Math.random() * 120),
    costFCFA: cfg.costPerSmsFCFA,
    errorReason: failed ? 'Échec simulé passerelle' : undefined,
    triggeredBy,
    createdAt: new Date().toISOString(),
  };
  ctx.state.smsLogs.unshift(log);
  return log;
}

export function deductInventoryForTicket(ctx: ErpRuntimeContext, ticket: WashTicket): void {
  if (ctx.ticketInventoryDeducted.has(ticket.id)) return;
  const pkg = ctx.state.packages.find((p) => p.id === ticket.packageId);
  if (!pkg) return;
  ctx.ticketInventoryDeducted.add(ticket.id);
  const items = ctx.state.inventory.filter((i) => i.tenantId === ticket.tenantId && i.stationId === ticket.stationId);
  const mapDeduction = (matcher: (name: string) => boolean, ml: number) => {
    if (ml <= 0) return;
    const item = items.find((i) => matcher(i.name.toLowerCase()));
    if (!item) return;
    const deducted = Math.min(item.quantityMilli, ml);
    item.quantityMilli = Math.max(0, item.quantityMilli - ml);
    item.updatedAt = new Date().toISOString();
    ctx.state.inventoryConsumptions.push({
      id: ctx.uid('cons'),
      tenantId: ticket.tenantId,
      stationId: ticket.stationId,
      ticketId: ticket.id,
      inventoryItemId: item.id,
      quantityMilliDeducted: deducted,
      costFCFA: Math.round((deducted / 1000) * item.unitCostFCFA),
      createdAt: new Date().toISOString(),
    });
  };
  mapDeduction((n) => n.includes('shamp'), pkg.shampooMl);
  mapDeduction((n) => n.includes('cire'), pkg.waxMl);
  mapDeduction((n) => n.includes('jant'), pkg.rimCleanerMl);
}
