import type { CashClosuresHistoryResponse } from '../../types/erp.ts';
import { formatDateTimeFR, formatFCFAPrint, pdfSafeText } from './typesAndBuilders.ts';

export async function exportClosuresSummaryPDF(
  summary: CashClosuresHistoryResponse,
  tenantName: string,
  scopeLabel: string,
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const periodLabel =
    summary.dateFrom || summary.dateTo
      ? `Periode : ${summary.dateFrom || '...'} au ${summary.dateTo || '...'}`
      : "Periode : Tout l'historique";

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
  doc.text(pdfSafeText(`Genere le ${formatDateTimeFR(new Date().toISOString())}`), 283, 21, { align: 'right' });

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

  const filename = `Recap-Clotures-Caisse-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

export function buildClosuresCSVContent(summary: CashClosuresHistoryResponse): string {
  const header = [
    'Date', 'Heure Ouverture', 'Heure Cloture', 'Code Station', 'Station', 'Statut',
    'Tickets Payes', 'Fond Initial (FCFA)', 'Entrees Especes (FCFA)', 'Sorties Caisse (FCFA)',
    'Remboursements (FCFA)', 'Theorique (FCFA)', 'Compte Physique (FCFA)', 'Ecart (FCFA)',
    'Ouvert Par', 'Cloture Par',
  ];
  const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;

  const rows = summary.items.map((item) => {
    const s = item.session;
    const counted = typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
    return [
      (s.closedAt ?? s.openedAt).slice(0, 10), s.openedAt.slice(11, 16), s.closedAt ? s.closedAt.slice(11, 16) : '',
      item.stationCode, item.stationName, s.status, item.paidTicketsCount, s.openingFloatFCFA,
      s.totalCashInFCFA, s.totalCashOutFCFA, s.totalRefundsFCFA, s.expectedCashFCFA, counted,
      s.varianceFCFA ?? 0, s.openedBy, s.closedBy ?? '',
    ].map(escapeCsv).join(';');
  });

  const totalRow = [
    'TOTAL PERIODE', '', '', '', `${summary.totals.sessionsCount} session(s)`,
    `${summary.totals.closedCount} cloturee(s)`, '', summary.totals.openingFloatFCFA,
    summary.totals.totalCashInFCFA, summary.totals.totalCashOutFCFA, summary.totals.totalRefundsFCFA,
    summary.totals.expectedCashFCFA, summary.totals.countedCashFCFA, summary.totals.varianceFCFA, '', '',
  ].map(escapeCsv).join(';');

  return `\uFEFF${[header.map(escapeCsv).join(';'), ...rows, totalRow].join('\n')}`;
}

export function exportClosuresSummaryCSV(summary: CashClosuresHistoryResponse): string {
  const csv = buildClosuresCSVContent(summary);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const filename = `Recap-Clotures-Caisse-${new Date().toISOString().slice(0, 10)}.csv`;
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return filename;
}
