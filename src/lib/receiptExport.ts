import {
  VEHICLE_CATEGORY_LABELS,
  type CashClosuresHistoryResponse,
  type CashDenominationCount,
  type CashLedgerEntry,
  type CashSession,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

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

function pdfSafeText(value: string): string {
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
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${digits} FCFA`;
}

export function buildWashReceiptData(
  ticket: WashTicket,
  workspace: WorkspaceSnapshot,
  ledgerEntry?: CashLedgerEntry
): WashReceiptDocument {
  const station =
    workspace.stations.find((s) => s.id === ticket.stationId) ??
    workspace.stations.find((s) => s.id === workspace.activeStationId);
  const washer = workspace.washers.find((w) => w.id === ticket.washerId);
  const bay = workspace.bays.find((b) => b.id === ticket.bayId);
  const matchedLedger =
    ledgerEntry ??
    workspace.cashLedger.find(
      (e) => e.ticketId === ticket.id && e.entryType === 'PAYMENT_IN'
    );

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
    stationName: station?.name ?? 'Station IvoireWash',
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
  workspace: WorkspaceSnapshot
): ClosureZReceiptDocument {
  const station =
    workspace.stations.find((s) => s.id === session.stationId) ??
    workspace.stations.find((s) => s.id === workspace.activeStationId);
  const sessionEntries = workspace.cashLedger.filter((e) => e.sessionId === session.id);

  return {
    kind: 'CASH_CLOSURE_Z',
    documentTitle:
      session.status === 'CLOTUREE' ? 'TICKET DE CLÔTURE Z' : 'SITUATION CAISSE PROVISOIRE',
    reference: session.id.toUpperCase(),
    issuedAt: session.closedAt ?? new Date().toISOString(),
    tenantName: workspace.tenant.name,
    stationName: station?.name ?? 'Station IvoireWash',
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

function formatDateTimeFR(iso: string): string {
  return pdfSafeText(
    new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
}

export function exportReceiptToPDF(data: ReceiptDocumentData, format: ReceiptFormat): string {
  // Déprécié côté bundle : passer par exportReceiptToPDFAsync pour un import
  // dynamique de jsPDF. Conservé pour compatibilité d'appel.
  throw new Error('Utilisez exportReceiptToPDFAsync (jsPDF est chargé dynamiquement).');
}

export async function exportReceiptToPDFAsync(data: ReceiptDocumentData, format: ReceiptFormat): Promise<string> {
  const { jsPDF } = await import('jspdf');
  if (format === 'a4-pdf') {
    return generateA4PDF(data, jsPDF);
  }
  return generateThermalPDF(data, format === 'thermal-58' ? 58 : 80, jsPDF);
}

function generateThermalPDF(data: ReceiptDocumentData, widthMm: 58 | 80, JSBlob: typeof import('jspdf').jsPDF): string {
  const marginX = widthMm === 58 ? 3.5 : 4.5;
  const contentW = widthMm - marginX * 2;
  const estimatedHeight =
    data.kind === 'WASH_RECEIPT'
      ? 145 + (data.extraOptions.length > 0 ? 8 : 0) + (data.discountFCFA > 0 ? 6 : 0)
      : 165;

  const doc = new JSBlob({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, estimatedHeight],
  });

  const baseFont = widthMm === 58 ? 7.5 : 8.5;
  const smallFont = widthMm === 58 ? 6.5 : 7.5;
  const titleFont = widthMm === 58 ? 9.5 : 11;
  let y = 6;

  const centerText = (text: string, size: number, bold = false) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(pdfSafeText(text), widthMm / 2, y, { align: 'center', maxWidth: contentW });
    y += size * 0.48 + 1.2;
  };

  const row = (left: string, right: string, bold = false, size = baseFont) => {
    doc.setFont('courier', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(pdfSafeText(left), marginX, y);
    doc.text(pdfSafeText(right), widthMm - marginX, y, { align: 'right' });
    y += size * 0.48 + 1.2;
  };

  const divider = () => {
    doc.setFont('courier', 'normal');
    doc.setFontSize(smallFont);
    doc.text(widthMm === 58 ? '--------------------------------' : '----------------------------------------', widthMm / 2, y, {
      align: 'center',
    });
    y += 3.5;
  };

  centerText(data.tenantName.toUpperCase(), titleFont, true);
  centerText(`${data.stationName} (${data.stationCode})`, baseFont, true);
  centerText(data.commune, smallFont, false);
  divider();
  centerText(data.documentTitle, baseFont, true);
  centerText(formatDateTimeFR(data.issuedAt), smallFont, false);
  divider();

  if (data.kind === 'WASH_RECEIPT') {
    row('Ticket N°:', data.ticketNumber, true);
    row('Plaque:', data.licensePlate, true);
    row('Véhicule:', data.vehicleModel.slice(0, widthMm === 58 ? 16 : 22), false, smallFont);
    row('Gabarit:', data.categoryLabel, false, smallFont);
    row('Client:', data.clientName.slice(0, widthMm === 58 ? 16 : 22), false, smallFont);
    row('Poste / Laveur:', data.bayName, false, smallFont);
    divider();
    row(data.packageName, formatFCFAPrint(data.basePriceFCFA), true);
    if (data.optionsPriceFCFA > 0) {
      row(
        `Options (${data.extraOptions.length})`,
        `+${formatFCFAPrint(data.optionsPriceFCFA)}`,
        false,
        smallFont
      );
      doc.setFont('courier', 'normal');
      doc.setFontSize(smallFont - 0.5);
      doc.text(pdfSafeText(`  ${data.extraOptions.join(', ')}`), marginX, y, {
        maxWidth: contentW,
      });
      y += 4;
    }
    if (data.discountFCFA > 0) {
      row('Fidélité 10e:', `-${formatFCFAPrint(data.discountFCFA)}`, false, smallFont);
    }
    divider();
    row('TOTAL NET:', formatFCFAPrint(data.totalFCFA), true, baseFont + 1.5);
    if (data.isPaid) {
      row('Mode:', 'ESPECES (XOF)', false, smallFont);
      row('Billet remis:', formatFCFAPrint(data.cashReceivedFCFA), false, smallFont);
      row('Monnaie rendue:', formatFCFAPrint(data.changeReturnedFCFA), true, smallFont);
      row('Caissier:', data.operatorName.slice(0, 18), false, smallFont);
    } else {
      row('Statut:', 'A ENCAISSER ESPECES', true, smallFont);
    }
    divider();
    centerText('Paiement en especes uniquement', smallFont, false);
    centerText('Merci de votre confiance !', baseFont, true);

    const filename = `Ticket-${data.ticketNumber}-${widthMm}mm.pdf`;
    doc.save(filename);
    return filename;
  } else {
    row('Session:', data.sessionId.slice(0, 14), true, smallFont);
    row('Statut:', data.status, true, smallFont);
    row('Ouverte par:', data.openedBy.slice(0, 16), false, smallFont);
    row('Ouverture:', formatDateTimeFR(data.openedAt), false, smallFont);
    if (data.closedAt) {
      row('Clôture:', formatDateTimeFR(data.closedAt), false, smallFont);
    }
    divider();
    row('Fond initial:', formatFCFAPrint(data.openingFloatFCFA), false, smallFont);
    row('Entrées lavages:', `+${formatFCFAPrint(data.totalCashInFCFA)}`, false, smallFont);
    row('Sorties caisse:', `-${formatFCFAPrint(data.totalCashOutFCFA)}`, false, smallFont);
    row('Remboursements:', `-${formatFCFAPrint(data.totalRefundsFCFA)}`, false, smallFont);
    divider();
    row('THEORIQUE:', formatFCFAPrint(data.expectedCashFCFA), true, baseFont + 0.5);
    if (typeof data.countedCashFCFA === 'number') {
      row('COMPTE TIROIR:', formatFCFAPrint(data.countedCashFCFA), true, baseFont);
      row('ECART:', formatFCFAPrint(data.varianceFCFA ?? 0), true, baseFont);
    }
    if (data.denominations) {
      divider();
      centerText('BILLETAGE CFA', smallFont, true);
      row('10 000 F x', String(data.denominations.b10000), false, smallFont);
      row('5 000 F x', String(data.denominations.b5000), false, smallFont);
      row('2 000 F x', String(data.denominations.b2000), false, smallFont);
      row('1 000 F x', String(data.denominations.b1000), false, smallFont);
      row('500 F x', String(data.denominations.b500), false, smallFont);
      row('Pièces:', formatFCFAPrint(data.denominations.coins), false, smallFont);
    }
    divider();
    centerText(`${data.transactionsCount} écritures grand livre`, smallFont, false);

    const filename = `ClotureZ-${data.stationCode}-${data.issuedAt.slice(0, 10)}.pdf`;
    doc.save(filename);
    return filename;
  }
}

function generateA4PDF(data: ReceiptDocumentData, JSBlob: typeof import('jspdf').jsPDF): string {
  const doc = new JSBlob({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // Top Header Band
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 210, 40, 'F');

  doc.setFillColor(6, 182, 212);
  doc.rect(0, 38.5, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(pdfSafeText(data.tenantName), 16, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(`${data.stationName} (${data.stationCode}) | ${data.commune}`), 16, 25);
  doc.text(pdfSafeText('IvoireWash ERP | Gestion Station Lavage Cote d\'Ivoire'), 16, 31);

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfSafeText(data.documentTitle), 194, 17, { align: 'right' });

  doc.setTextColor(226, 232, 240);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(
    pdfSafeText(data.kind === 'WASH_RECEIPT' ? data.ticketNumber : data.reference),
    194,
    25,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(formatDateTimeFR(data.issuedAt), 194, 31, { align: 'right' });

  let y = 54;
  doc.setTextColor(15, 23, 42);

  if (data.kind === 'WASH_RECEIPT') {
    // Client & Vehicle Summary Box
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(16, y, 178, 34, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('CLIENT & VEHICULE', 22, y + 8);
    doc.text('OPERATION STATION', 112, y + 8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(data.clientName), 22, y + 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(pdfSafeText(`Tel: ${data.clientPhone}`), 22, y + 22);
    doc.text(pdfSafeText(`Plaque: ${data.licensePlate} | ${data.vehicleModel}`), 22, y + 28);

    doc.text(pdfSafeText(`Gabarit: ${data.categoryLabel}`), 112, y + 16);
    doc.text(pdfSafeText(`Poste: ${data.bayName}`), 112, y + 22);
    doc.text(pdfSafeText(`Laveur: ${data.washerName}`), 112, y + 28);

    y += 46;

    // Itemized Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(16, y, 178, 10, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('DESIGNATION DE LA PRESTATION', 22, y + 6.5);
    doc.text('MONTANT (FCFA)', 188, y + 6.5, { align: 'right' });

    y += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(data.packageName), 22, y);
    doc.setFont('courier', 'bold');
    doc.text(formatFCFAPrint(data.basePriceFCFA), 188, y, { align: 'right' });

    y += 8;
    doc.setDrawColor(226, 232, 240);
    doc.line(16, y, 194, y);
    y += 8;

    if (data.optionsPriceFCFA > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text(pdfSafeText(`Options (${data.extraOptions.join(', ')})`), 22, y);
      doc.setFont('courier', 'normal');
      doc.text(`+${formatFCFAPrint(data.optionsPriceFCFA)}`, 188, y, { align: 'right' });
      y += 8;
      doc.line(16, y, 194, y);
      y += 8;
    }

    if (data.discountFCFA > 0) {
      doc.setTextColor(16, 185, 129);
      doc.setFont('helvetica', 'bold');
      doc.text('Remise fidelite (10e lavage offert)', 22, y);
      doc.setFont('courier', 'bold');
      doc.text(`-${formatFCFAPrint(data.discountFCFA)}`, 188, y, { align: 'right' });
      y += 8;
      doc.setTextColor(15, 23, 42);
      doc.line(16, y, 194, y);
      y += 8;
    }

    // Payment Summary Box
    y += 4;
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(102, y, 92, data.isPaid ? 40 : 22, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('TOTAL NET', 108, y + 9);
    doc.setFont('courier', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(5, 150, 105);
    doc.text(formatFCFAPrint(data.totalFCFA), 188, y + 9, { align: 'right' });

    if (data.isPaid) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text('Especes remises:', 108, y + 19);
      doc.setFont('courier', 'normal');
      doc.text(formatFCFAPrint(data.cashReceivedFCFA), 188, y + 19, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.text('Monnaie rendue:', 108, y + 26);
      doc.setFont('courier', 'bold');
      doc.text(formatFCFAPrint(data.changeReturnedFCFA), 188, y + 26, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafeText(`Regle en especes | Caissier: ${data.operatorName}`), 108, y + 34);
    }

    // Ledger traceability footer
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(
        `Mode de reglement: Especes XOF (FCFA) uniquement | Ref. Grand Livre: ${data.ledgerEntryId ?? 'En attente de reglement'}`
      ),
      16,
      274
    );
    doc.text('IvoireWash ERP - Recu officiel client', 16, 280);

    const filename = `Recu-${data.ticketNumber}-A4.pdf`;
    doc.save(filename);
    return filename;
  } else {
    // Cash Closure Z A4 PDF
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(16, y, 178, 28, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(pdfSafeText(`Session: ${data.sessionId} (${data.status})`), 22, y + 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(pdfSafeText(`Ouverte le ${formatDateTimeFR(data.openedAt)} par ${data.openedBy}`), 22, y + 16);
    if (data.closedAt) {
      doc.text(
        pdfSafeText(`Cloturee le ${formatDateTimeFR(data.closedAt)} par ${data.closedBy ?? data.openedBy}`),
        22,
        y + 22
      );
    }

    y += 38;
    const rows: Array<[string, string, boolean?]> = [
      ['Fond initial d\'ouverture', formatFCFAPrint(data.openingFloatFCFA)],
      ['Total entrees especes (Lavages)', `+${formatFCFAPrint(data.totalCashInFCFA)}`],
      ['Total sorties caisse & avances', `-${formatFCFAPrint(data.totalCashOutFCFA)}`],
      ['Total remboursements compensatoires', `-${formatFCFAPrint(data.totalRefundsFCFA)}`],
      ['SOLDE THEORIQUE TIROIR', formatFCFAPrint(data.expectedCashFCFA), true],
    ];

    if (typeof data.countedCashFCFA === 'number') {
      rows.push(['TOTAL COMPTE PHYSIQUE', formatFCFAPrint(data.countedCashFCFA), true]);
      rows.push(['ECART DE CAISSE', formatFCFAPrint(data.varianceFCFA ?? 0), true]);
    }

    rows.forEach(([label, val, bold]) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(bold ? 11 : 10);
      doc.text(pdfSafeText(label), 22, y);
      doc.setFont('courier', bold ? 'bold' : 'normal');
      doc.text(val, 188, y, { align: 'right' });
      y += 9;
      doc.setDrawColor(226, 232, 240);
      doc.line(16, y - 3, 194, y - 3);
    });

    if (data.denominations) {
      y += 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('DETAIL DU BILLETAGE CFA', 22, y);
      y += 8;
      const denoms: Array<[string, string]> = [
        ['Billets de 10 000 FCFA', `${data.denominations.b10000} (${formatFCFAPrint(data.denominations.b10000 * 10000)})`],
        ['Billets de 5 000 FCFA', `${data.denominations.b5000} (${formatFCFAPrint(data.denominations.b5000 * 5000)})`],
        ['Billets de 2 000 FCFA', `${data.denominations.b2000} (${formatFCFAPrint(data.denominations.b2000 * 2000)})`],
        ['Billets de 1 000 FCFA', `${data.denominations.b1000} (${formatFCFAPrint(data.denominations.b1000 * 1000)})`],
        ['Billets de 500 FCFA', `${data.denominations.b500} (${formatFCFAPrint(data.denominations.b500 * 500)})`],
        ['Pieces diverses', formatFCFAPrint(data.denominations.coins)],
      ];
      denoms.forEach(([lbl, val]) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.text(pdfSafeText(lbl), 22, y);
        doc.setFont('courier', 'normal');
        doc.text(val, 188, y, { align: 'right' });
        y += 7;
      });
    }

    const filename = `ClotureZ-${data.stationCode}-${data.issuedAt.slice(0, 10)}-A4.pdf`;
    doc.save(filename);
    return filename;
  }
}

export async function exportClosuresSummaryPDF(
  summary: CashClosuresHistoryResponse,
  tenantName: string,
  scopeLabel: string
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const periodLabel =
    summary.dateFrom || summary.dateTo
      ? `Periode : ${summary.dateFrom || '...'} au ${summary.dateTo || '...'}`
      : 'Periode : Tout l\'historique';

  // Header
  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 297, 32, 'F');
  doc.setFillColor(6, 182, 212);
  doc.rect(0, 30.5, 297, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(pdfSafeText(tenantName), 14, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(`${scopeLabel} | ${periodLabel}`), 14, 21);

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('RECAPITULATIF GERANT - CLOTURES DE CAISSE', 283, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(226, 232, 240);
  doc.text(pdfSafeText(`Genere le ${formatDateTimeFR(new Date().toISOString())}`), 283, 21, {
    align: 'right',
  });

  // KPI Summary Strip
  let y = 40;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, 269, 18, 2.5, 2.5, 'FD');

  const kpiCols = [
    { label: 'Sessions / Clotures Z', value: `${summary.totals.sessionsCount} (${summary.totals.closedCount} Z)` },
    { label: 'Entrees Especes', value: `+${formatFCFAPrint(summary.totals.totalCashInFCFA)}` },
    { label: 'Sorties & Remb.', value: `-${formatFCFAPrint(summary.totals.totalCashOutFCFA + summary.totals.totalRefundsFCFA)}` },
    { label: 'Theorique Tiroir', value: formatFCFAPrint(summary.totals.expectedCashFCFA) },
    { label: 'Compte Physique', value: formatFCFAPrint(summary.totals.countedCashFCFA) },
    { label: 'Ecart Cumule', value: formatFCFAPrint(summary.totals.varianceFCFA) },
  ];

  kpiCols.forEach((col, i) => {
    const x = 18 + i * 44.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(col.label), x, y + 6.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafeText(col.value), x, y + 13.5);
  });

  y += 26;

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 269, 8.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Date', 17, y + 5.7);
    doc.text('Station', 44, y + 5.7);
    doc.text('Statut', 92, y + 5.7);
    doc.text('Fond Init.', 128, y + 5.7, { align: 'right' });
    doc.text('Entrees', 158, y + 5.7, { align: 'right' });
    doc.text('Sorties/Remb.', 188, y + 5.7, { align: 'right' });
    doc.text('Theorique', 218, y + 5.7, { align: 'right' });
    doc.text('Compte', 246, y + 5.7, { align: 'right' });
    doc.text('Ecart', 268, y + 5.7, { align: 'right' });
    doc.text('Resp.', 281, y + 5.7, { align: 'right' });
    y += 12;
  };

  drawTableHeader();

  summary.items.forEach((item) => {
    if (y > 188) {
      doc.addPage();
      y = 18;
      drawTableHeader();
    }
    const s = item.session;
    const refDate = (s.closedAt ?? s.openedAt).slice(0, 10);
    const outTotal = s.totalCashOutFCFA + s.totalRefundsFCFA;
    const counted = typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
    const variance = s.varianceFCFA ?? 0;

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(refDate, 17, y);

    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafeText(item.stationName.slice(0, 22)), 44, y);
    doc.text(s.status === 'CLOTUREE' ? 'Cloturee Z' : 'Ouverte', 92, y);

    doc.setFont('courier', 'normal');
    doc.text(formatFCFAPrint(s.openingFloatFCFA).replace(' FCFA', ''), 128, y, { align: 'right' });
    doc.text(`+${formatFCFAPrint(s.totalCashInFCFA).replace(' FCFA', '')}`, 158, y, { align: 'right' });
    doc.text(`-${formatFCFAPrint(outTotal).replace(' FCFA', '')}`, 188, y, { align: 'right' });
    doc.text(formatFCFAPrint(s.expectedCashFCFA).replace(' FCFA', ''), 218, y, { align: 'right' });
    doc.text(formatFCFAPrint(counted).replace(' FCFA', ''), 246, y, { align: 'right' });
    doc.text(formatFCFAPrint(variance).replace(' FCFA', ''), 268, y, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafeText((s.closedBy ?? s.openedBy).slice(0, 12)), 281, y, { align: 'right' });

    y += 6.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y - 2, 283, y - 2);
    y += 1.5;
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `Recap-Clotures-Caisse-${dateTag}.pdf`;
  doc.save(filename);
  return filename;
}

export function buildClosuresCSVContent(summary: CashClosuresHistoryResponse): string {
  const header = [
    'Date',
    'Heure Ouverture',
    'Heure Cloture',
    'Code Station',
    'Station',
    'Statut',
    'Tickets Payes',
    'Fond Initial (FCFA)',
    'Entrees Especes (FCFA)',
    'Sorties Caisse (FCFA)',
    'Remboursements (FCFA)',
    'Theorique (FCFA)',
    'Compte Physique (FCFA)',
    'Ecart (FCFA)',
    'Ouvert Par',
    'Cloture Par',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = summary.items.map((item) => {
    const s = item.session;
    const counted = typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
    return [
      (s.closedAt ?? s.openedAt).slice(0, 10),
      s.openedAt.slice(11, 16),
      s.closedAt ? s.closedAt.slice(11, 16) : '',
      item.stationCode,
      item.stationName,
      s.status,
      item.paidTicketsCount,
      s.openingFloatFCFA,
      s.totalCashInFCFA,
      s.totalCashOutFCFA,
      s.totalRefundsFCFA,
      s.expectedCashFCFA,
      counted,
      s.varianceFCFA ?? 0,
      s.openedBy,
      s.closedBy ?? '',
    ]
      .map(escapeCsv)
      .join(';');
  });

  const totalRow = [
    'TOTAL PERIODE',
    '',
    '',
    '',
    `${summary.totals.sessionsCount} session(s)`,
    `${summary.totals.closedCount} cloturee(s)`,
    '',
    summary.totals.openingFloatFCFA,
    summary.totals.totalCashInFCFA,
    summary.totals.totalCashOutFCFA,
    summary.totals.totalRefundsFCFA,
    summary.totals.expectedCashFCFA,
    summary.totals.countedCashFCFA,
    summary.totals.varianceFCFA,
    '',
    '',
  ]
    .map(escapeCsv)
    .join(';');

  return `\uFEFF${[header.map(escapeCsv).join(';'), ...rows, totalRow].join('\n')}`;
}

export function exportClosuresSummaryCSV(summary: CashClosuresHistoryResponse): string {
  const csv = buildClosuresCSVContent(summary);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateTag = new Date().toISOString().slice(0, 10);
  const filename = `Recap-Clotures-Caisse-${dateTag}.csv`;
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}
