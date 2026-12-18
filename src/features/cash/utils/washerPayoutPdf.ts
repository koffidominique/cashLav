import { jsPDF } from 'jspdf';
import {
  formatBreakdownCompact,
  type CfaBreakdown,
  type RoundingStepFCFA,
} from '../../../lib/cfaRounding.ts';
import { formatFCFAPrint } from '../../../lib/receiptExport.ts';
import type { WasherStatus } from '../../../types/erp.ts';

export interface WasherRowStats {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: WasherStatus;
  washCount: number;
  generatedRevenueFCFA: number;
  totalCommission: number;
  advances: number;
  netDue: number;
}

export type SplitStrategy = 'EQUAL' | 'WASH_COUNT' | 'REVENUE';

export interface WasherPayoutAllocation extends WasherRowStats {
  commissionDue: number;
  rawTipShare: number;
  rawTotal: number;
  roundedTotal: number;
  roundingDelta: number;
  commissionSettled: number;
  tipSettled: number;
  breakdown: CfaBreakdown;
}

export function exportWasherPayoutsPDF(params: {
  tenantName: string;
  stationName: string;
  stationCode: string;
  splitStrategy: SplitStrategy;
  roundingStep: RoundingStepFCFA;
  roundedTotalSum: number;
  aggregatedBreakdown: CfaBreakdown;
  allocationRows: WasherPayoutAllocation[];
}): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const safe = (str: string) =>
    str.replace(/[\u202F\u00A0]/g, ' ').replace(/[’‘]/g, "'").replace(/[—–]/g, '-');

  doc.setFillColor(11, 15, 23);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 32.5, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('BORDEREAU FIN DE SERVICE - POURBOIRES & COMMISSIONS', 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(safe(`${params.tenantName} | ${params.stationName} | ${new Date().toLocaleString('fr-FR')}`), 14, 24);

  let y = 46;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  const strategyLabel =
    params.splitStrategy === 'EQUAL'
      ? 'Equitable'
      : params.splitStrategy === 'WASH_COUNT'
        ? 'Prorata lavages'
        : 'Prorata CA';
  doc.text(
    safe(`Regle: ${strategyLabel} | Arrondi: ${params.roundingStep} FCFA | Total remis: ${formatFCFAPrint(params.roundedTotalSum)}`),
    14,
    y,
  );

  y += 10;
  doc.setFillColor(241, 245, 249);
  doc.rect(14, y, 182, 9, 'F');
  doc.setFontSize(8.5);
  doc.text('LAVEUR', 17, y + 6);
  doc.text('COMM. DUE', 80, y + 6, { align: 'right' });
  doc.text('POURBOIRE', 108, y + 6, { align: 'right' });
  doc.text('ARRONDI', 132, y + 6, { align: 'right' });
  doc.text('NET ESPEC.', 162, y + 6, { align: 'right' });
  doc.text('EMARGEMENT', 193, y + 6, { align: 'right' });

  y += 15;
  for (const r of params.allocationRows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(safe(r.fullName), 17, y);
    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.text(formatFCFAPrint(r.commissionDue).replace(' FCFA', ''), 80, y, { align: 'right' });
    doc.text(formatFCFAPrint(r.rawTipShare).replace(' FCFA', ''), 108, y, { align: 'right' });
    doc.text(`${r.roundingDelta >= 0 ? '+' : ''}${r.roundingDelta}`, 132, y, { align: 'right' });
    doc.setFont('courier', 'bold');
    doc.text(formatFCFAPrint(r.roundedTotal), 162, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.text('___________', 193, y, { align: 'right' });

    y += 5;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(safe(`Coupures: ${formatBreakdownCompact(r.breakdown)}`), 17, y);
    doc.setTextColor(15, 23, 42);
    y += 7;
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y - 3, 196, y - 3);
  }

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('BILLETAGE TOTAL A PREPARER :', 14, y);
  y += 6;
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  doc.text(safe(formatBreakdownCompact(params.aggregatedBreakdown)), 14, y, { maxWidth: 182 });

  const filename = `Repartition-Laveurs-${params.stationCode || 'ST'}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}
