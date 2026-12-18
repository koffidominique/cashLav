import { generateA4PDF } from './receipt/a4Pdf.ts';
import { generateThermalPDF } from './receipt/thermalPdf.ts';
import type { ReceiptDocumentData, ReceiptFormat } from './receipt/typesAndBuilders.ts';

export {
  buildClosureReceiptData,
  buildWashReceiptData,
  formatFCFAPrint,
  type ClosureZReceiptDocument,
  type ReceiptDocumentData,
  type ReceiptFormat,
  type WashReceiptDocument,
} from './receipt/typesAndBuilders.ts';

export {
  buildClosuresCSVContent,
  exportClosuresSummaryCSV,
  exportClosuresSummaryPDF,
} from './receipt/closuresSummaryExport.ts';

export function exportReceiptToPDF(_data: ReceiptDocumentData, _format: ReceiptFormat): string {
  throw new Error('Utilisez exportReceiptToPDFAsync (jsPDF est chargé dynamiquement).');
}

export async function exportReceiptToPDFAsync(
  data: ReceiptDocumentData,
  format: ReceiptFormat,
): Promise<string> {
  const { jsPDF } = await import('jspdf');
  if (format === 'a4-pdf') {
    return generateA4PDF(data, jsPDF);
  }
  return generateThermalPDF(data, format === 'thermal-58' ? 58 : 80, jsPDF);
}
