import type { jsPDF } from 'jspdf';
import {
  formatDateTimeFR,
  formatFCFAPrint,
  pdfSafeText,
  type ReceiptDocumentData,
} from './typesAndBuilders.ts';

export function generateThermalPDF(
  data: ReceiptDocumentData,
  widthMm: 58 | 80,
  JSBlob: typeof jsPDF,
): string {
  const marginX = widthMm === 58 ? 3.5 : 4.5;
  const contentW = widthMm - marginX * 2;
  const estimatedHeight =
    data.kind === 'WASH_RECEIPT'
      ? 145 + (data.extraOptions.length > 0 ? 8 : 0) + (data.discountFCFA > 0 ? 6 : 0)
      : 165;

  const doc = new JSBlob({ orientation: 'portrait', unit: 'mm', format: [widthMm, estimatedHeight] });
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
    doc.text(widthMm === 58 ? '--------------------------------' : '----------------------------------------', widthMm / 2, y, { align: 'center' });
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
      row(`Options (${data.extraOptions.length})`, `+${formatFCFAPrint(data.optionsPriceFCFA)}`, false, smallFont);
      doc.setFont('courier', 'normal');
      doc.setFontSize(smallFont - 0.5);
      doc.text(pdfSafeText(`  ${data.extraOptions.join(', ')}`), marginX, y, { maxWidth: contentW });
      y += 4;
    }
    if (data.discountFCFA > 0) row('Fidélité 10e:', `-${formatFCFAPrint(data.discountFCFA)}`, false, smallFont);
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
  }

  row('Session:', data.sessionId.slice(0, 14), true, smallFont);
  row('Statut:', data.status, true, smallFont);
  row('Ouverte par:', data.openedBy.slice(0, 16), false, smallFont);
  row('Ouverture:', formatDateTimeFR(data.openedAt), false, smallFont);
  if (data.closedAt) row('Clôture:', formatDateTimeFR(data.closedAt), false, smallFont);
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
