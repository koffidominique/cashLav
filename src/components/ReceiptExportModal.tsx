import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, FileDown, Printer, Receipt, X } from 'lucide-react';
import {
  exportReceiptToPDFAsync,
  type ReceiptDocumentData,
  type ReceiptFormat,
} from '../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  MODAL_BACKDROP,
  MODAL_PANEL,
  SPRING_SNAPPY,
} from '../lib/motion.ts';
import { ReceiptA4Paper } from '../features/cash/components/ReceiptA4Paper.tsx';
import { ReceiptThermalPaper } from '../features/cash/components/ReceiptThermalPaper.tsx';

interface ReceiptExportModalProps {
  receipt: ReceiptDocumentData;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{ id: ReceiptFormat; label: string; hint: string }> = [
  { id: 'thermal-80', label: 'Thermique 80mm', hint: 'Imprimante caisse standard' },
  { id: 'thermal-58', label: 'Thermique 58mm', hint: 'Rouleau compact mobile' },
  { id: 'a4-pdf', label: 'PDF Client A4', hint: 'Facture / reçu entreprise' },
];

export const ReceiptExportModal: React.FC<ReceiptExportModalProps> = ({ receipt, onClose }) => {
  const [format, setFormat] = useState<ReceiptFormat>('thermal-80');
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  const renderPaper = () =>
    format === 'a4-pdf' ? (
      <ReceiptA4Paper receipt={receipt} />
    ) : (
      <ReceiptThermalPaper receipt={receipt} isNarrow={format === 'thermal-58'} />
    );

  const printPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <div id="washflow-print-portal" className={`hidden print-target-${format}`} aria-hidden="true">
            {renderPaper()}
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      {printPortal}
      <motion.div
        variants={MODAL_BACKDROP}
        initial="initial"
        animate="animate"
        exit="exit"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-4"
      >
        <motion.div
          variants={MODAL_PANEL}
          initial="initial"
          animate="animate"
          exit="exit"
          className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
        >
          <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

          <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Receipt className="w-5 h-5 text-cyan-500 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                  Aperçu, Impression & Export PDF
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                  {receipt.kind === 'WASH_RECEIPT'
                    ? `${receipt.ticketNumber} · ${receipt.licensePlate}`
                    : `${receipt.stationName} · ${receipt.reference}`}
                </p>
              </div>
            </div>
            <motion.button
              whileTap={{ scale: 0.92 }}
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </motion.button>
          </div>

          <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub">
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setFormat(opt.id); setDownloadedFile(null); }}
                    className={`relative min-h-[44px] px-2.5 py-2 rounded-lg text-center transition-colors cursor-pointer ${
                      active ? 'text-cyan-700 dark:text-cyan-300' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="receipt-format-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-[#182234] border border-cyan-500/35 shadow-[0_6px_14px_-4px_rgba(6,182,212,0.45)]"
                      />
                    )}
                    <span className="relative z-10 block text-xs font-semibold whitespace-nowrap">{opt.label}</span>
                    <span className="relative z-10 hidden sm:block text-[10px] opacity-75">{opt.hint}</span>
                  </button>
                );
              })}
            </div>

            {downloadedFile && (
              <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2.5 text-xs text-emerald-500 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>PDF téléchargé : {downloadedFile}</span>
              </div>
            )}

            <div className="rounded-2xl bg-slate-200/70 dark:bg-[#080B11] border border-slate-200 dark:border-white/[0.06] p-4 sm:p-6">
              {renderPaper()}
            </div>
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 bg-slate-50/70 dark:bg-[#0E141F]">
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-4 rounded-xl erp-surface-sub bg-white dark:bg-[#162032] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-cyan-500" />
              <span>Imprimer ({format === 'a4-pdf' ? 'A4' : 'Thermique'})</span>
            </motion.button>
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => void exportReceiptToPDFAsync(receipt, format).then(setDownloadedFile)}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-cyan inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>Télécharger PDF</span>
            </motion.button>
          </div>
        </motion.div>
      </motion.div>
    </>
  );
};
