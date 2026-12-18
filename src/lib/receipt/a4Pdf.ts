import type { jsPDF } from 'jspdf';
import {
  formatDateTimeFR,
  formatFCFAPrint,
  pdfSafeText,
  type ReceiptDocumentData,
} from './typesAndBuilders.ts';

export function generateA4PDF(data: ReceiptDocumentData, JSBlob: typeof jsPDF): string {
  const doc = new JSBlob({ orientation: 'portrait', unit: 'mm', format: 'a4' });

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
  doc.text("WashPilot ERP | Gestion Station Lavage Cote d'Ivoire", 16, 31);

  doc.setTextColor(34, 211, 238);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(pdfSafeText(data.documentTitle), 194, 17, { align: 'right' });

  doc.setTextColor(226, 232, 240);
  doc.setFont('courier', 'bold');
  doc.setFontSize(10);
  doc.text(pdfSafeText(data.kind === 'WASH_RECEIPT' ? data.ticketNumber : data.reference), 194, 25, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(formatDateTimeFR(data.issuedAt), 194, 31, { align: 'right' });

  let y = 54;
  doc.setTextColor(15, 23, 42);

  if (data.kind === 'WASH_RECEIPT') {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(16, y, 178, 34, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('CLIENT & VEHICULE', 22, y + 8);
    doc.text('OPERATION STATION', 112, y + 8);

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

    doc.setFillColor(241, 245, 249);
    doc.rect(16, y, 178, 10, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('DESIGNATION DE LA PRESTATION', 22, y + 6.5);
    doc.text('MONTANT (FCFA)', 188, y + 6.5, { align: 'right' });
    y += 16;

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

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafeText(`Mode de reglement: Especes XOF (FCFA) uniquement | Ref. Grand Livre: ${data.ledgerEntryId ?? 'En attente de reglement'}`), 16, 274);
    doc.text('WashPilot ERP - Recu officiel client', 16, 280);
    const filename = `Recu-${data.ticketNumber}-A4.pdf`;
    doc.save(filename);
    return filename;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(16, y, 178, 28, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(pdfSafeText(`Session: ${data.sessionId} (${data.status})`), 22, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(pdfSafeText(`Ouverte le ${formatDateTimeFR(data.openedAt)} par ${data.openedBy}`), 22, y + 16);
  if (data.closedAt) doc.text(pdfSafeText(`Cloturee le ${formatDateTimeFR(data.closedAt)} par ${data.closedBy ?? data.openedBy}`), 22, y + 22);

  y += 38;
  const rows: Array<[string, string, boolean?]> = [
    ["Fond initial d'ouverture", formatFCFAPrint(data.openingFloatFCFA)],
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
