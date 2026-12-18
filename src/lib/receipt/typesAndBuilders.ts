import {
  VEHICLE_CATEGORY_LABELS,
  type CashDenominationCount,
  type CashLedgerEntry,
  type CashSession,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../../types/erp.ts';

export type ReceiptFormat = 'thermal-80' | 'thermal-58' | 'a4-pdf';

export interface WashReceiptDocument {
  kind: 'WASH_RECEIPT';
  documentTitle: string;
  reference: string;
  issuedAt: string;
  tenantName: string;
  stationName: string;
  stationCode: string;
  commune: string;
  ticketNumber: string;
  ticketStatus: WashTicket['status'];
  isPaid: boolean;
  clientName: string;
  clientPhone: string;
  licensePlate: string;
  vehicleModel: string;
  categoryLabel: string;
  packageName: string;
  extraOptions: string[];
  washerName: string;
  bayName: string;
  basePriceFCFA: number;
  optionsPriceFCFA: number;
  discountFCFA: number;
  isLoyaltyFree: boolean;
  totalFCFA: number;
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  operatorName: string;
  ledgerEntryId?: string;
}

export interface ClosureZReceiptDocument {
  kind: 'CASH_CLOSURE_Z';
  documentTitle: string;
  reference: string;
  issuedAt: string;
  tenantName: string;
  stationName: string;
  stationCode: string;
  commune: string;
  sessionId: string;
  openedAt: string;
  closedAt?: string;
  openedBy: string;
  closedBy?: string;
  status: CashSession['status'];
  openingFloatFCFA: number;
  totalCashInFCFA: number;
  totalCashOutFCFA: number;
  totalRefundsFCFA: number;
  expectedCashFCFA: number;
  countedCashFCFA?: number;
  varianceFCFA?: number;
  denominations?: CashDenominationCount;
  transactionsCount: number;
}

export type ReceiptDocumentData = WashReceiptDocument | ClosureZReceiptDocument;

export function pdfSafeText(value: string): string {
  return value
    .replace(/[\u202F\u00A0]/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, '-')
    .replace(/·/g, '|');
}

export function formatFCFAPrint(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

export function formatDateTimeFR(iso: string): string {
  return pdfSafeText(
    new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  );
}

export function buildWashReceiptData(
  ticket: WashTicket,
  workspace: WorkspaceSnapshot,
  ledgerEntry?: CashLedgerEntry,
): WashReceiptDocument {
  const station =
    workspace.stations.find((s) => s.id === ticket.stationId) ??
    workspace.stations.find((s) => s.id === workspace.activeStationId);
  const washer = workspace.washers.find((w) => w.id === ticket.washerId);
  const bay = workspace.bays.find((b) => b.id === ticket.bayId);
  const matchedLedger =
    ledgerEntry ??
    workspace.cashLedger.find((e) => e.ticketId === ticket.id && e.entryType === 'PAYMENT_IN');

  const isPaid = ticket.status === 'PAYE_ESPECES';
  const cashReceivedFCFA = matchedLedger?.cashReceivedFCFA ?? (isPaid ? ticket.totalFCFA : 0);
  const changeReturnedFCFA =
    matchedLedger?.changeReturnedFCFA ?? Math.max(0, cashReceivedFCFA - ticket.totalFCFA);

  return {
    kind: 'WASH_RECEIPT',
    documentTitle: isPaid ? 'REÇU DE LAVAGE & CAISSE' : 'TICKET DE PRISE EN CHARGE',
    reference: matchedLedger?.id ?? ticket.ticketNumber,
    issuedAt: ticket.paidAt ?? matchedLedger?.createdAt ?? ticket.createdAt,
    tenantName: workspace.tenant.name,
    stationName: station?.name ?? 'Station WashPilot',
    stationCode: station?.code ?? 'ST-01',
    commune: station?.commune ?? 'Abidjan',
    ticketNumber: ticket.ticketNumber,
    ticketStatus: ticket.status,
    isPaid,
    clientName: ticket.clientName || 'Client Passage',
    clientPhone: ticket.clientPhone || '+225',
    licensePlate: ticket.licensePlate,
    vehicleModel: ticket.vehicleModel,
    categoryLabel: VEHICLE_CATEGORY_LABELS[ticket.category],
    packageName: ticket.packageName,
    extraOptions: ticket.extraOptions ?? [],
    washerName: washer?.fullName ?? 'Équipe station',
    bayName: bay?.name ?? 'File d’attente',
    basePriceFCFA: ticket.basePriceFCFA,
    optionsPriceFCFA: ticket.optionsPriceFCFA,
    discountFCFA: ticket.discountFCFA,
    isLoyaltyFree: ticket.isLoyaltyFree,
    totalFCFA: ticket.totalFCFA,
    cashReceivedFCFA,
    changeReturnedFCFA,
    operatorName: matchedLedger?.operatorName ?? 'Caissier Station',
    ledgerEntryId: matchedLedger?.id,
  };
}

export function buildClosureReceiptData(
  session: CashSession,
  workspace: WorkspaceSnapshot,
): ClosureZReceiptDocument {
  const station =
    workspace.stations.find((s) => s.id === session.stationId) ??
    workspace.stations.find((s) => s.id === workspace.activeStationId);
  const sessionEntries = workspace.cashLedger.filter((e) => e.sessionId === session.id);

  return {
    kind: 'CASH_CLOSURE_Z',
    documentTitle: session.status === 'CLOTUREE' ? 'TICKET DE CLÔTURE Z' : 'SITUATION CAISSE PROVISOIRE',
    reference: session.id.toUpperCase(),
    issuedAt: session.closedAt ?? new Date().toISOString(),
    tenantName: workspace.tenant.name,
    stationName: station?.name ?? 'Station WashPilot',
    stationCode: station?.code ?? 'ST-01',
    commune: station?.commune ?? 'Abidjan',
    sessionId: session.id,
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    openedBy: session.openedBy,
    closedBy: session.closedBy,
    status: session.status,
    openingFloatFCFA: session.openingFloatFCFA,
    totalCashInFCFA: session.totalCashInFCFA,
    totalCashOutFCFA: session.totalCashOutFCFA,
    totalRefundsFCFA: session.totalRefundsFCFA,
    expectedCashFCFA: session.expectedCashFCFA,
    countedCashFCFA: session.countedCashFCFA,
    varianceFCFA: session.varianceFCFA,
    denominations: session.denominations,
    transactionsCount: sessionEntries.length,
  };
}
