import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, FileDown, Printer, Receipt, X } from 'lucide-react';
import {
  exportReceiptToPDF,
  formatFCFAPrint,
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

interface ReceiptExportModalProps {
  receipt: ReceiptDocumentData;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{ id: ReceiptFormat; label: string; hint: string }> = [
  { id: 'thermal-80', label: 'Thermique 80mm', hint: 'Imprimante caisse standard' },
  { id: 'thermal-58', label: 'Thermique 58mm', hint: 'Rouleau compact mobile' },
  { id: 'a4-pdf', label: 'PDF Client A4', hint: 'Facture / reçu entreprise' },
];

const ReceiptPaperContent: React.FC<{
  receipt: ReceiptDocumentData;
  format: ReceiptFormat;
}> = ({ receipt, format }) => {
  const isA4 = format === 'a4-pdf';
  const isNarrow = format === 'thermal-58';

  const formattedDate = new Date(receipt.issuedAt).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isA4) {
    return (
      <div className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-lg overflow-hidden text-xs">
        <div className="bg-[#0B0F17] text-white px-6 py-5 border-b-2 border-cyan-500 flex items-start justify-between gap-4">
          <div>
            <div className="text-base font-bold">{receipt.tenantName}</div>
            <div className="text-slate-300 text-[11px] mt-0.5">
              {receipt.stationName} ({receipt.stationCode}) · {receipt.commune}
            </div>
          </div>
          <div className="text-right">
            <div className="text-cyan-400 font-bold text-xs">{receipt.documentTitle}</div>
            <div className="font-mono font-semibold text-xs mt-0.5">
              {receipt.kind === 'WASH_RECEIPT' ? receipt.ticketNumber : receipt.reference}
            </div>
            <div className="text-slate-400 text-[11px]">{formattedDate}</div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {receipt.kind === 'WASH_RECEIPT' ? (
            <>
              <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    Client & Véhicule
                  </div>
                  <div className="font-bold text-sm text-slate-900 mt-1">{receipt.clientName}</div>
                  <div className="text-slate-600 font-mono">{receipt.clientPhone}</div>
                  <div className="text-slate-700 mt-1 font-mono font-semibold">
                    {receipt.licensePlate} · {receipt.vehicleModel}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    Détails Station
                  </div>
                  <div className="mt-1 text-slate-700">Gabarit : {receipt.categoryLabel}</div>
                  <div className="text-slate-700">Poste : {receipt.bayName}</div>
                  <div className="text-slate-700">Laveur : {receipt.washerName}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-4 py-2.5 flex justify-between font-semibold text-slate-700">
                  <span>Désignation</span>
                  <span>Montant (FCFA)</span>
                </div>
                <div className="divide-y divide-slate-200 px-4">
                  <div className="py-3 flex justify-between items-center">
                    <span className="font-medium text-slate-900">{receipt.packageName}</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {formatFCFAPrint(receipt.basePriceFCFA)}
                    </span>
                  </div>
                  {receipt.optionsPriceFCFA > 0 && (
                    <div className="py-3 flex justify-between items-center text-slate-600">
                      <span>Options ({receipt.extraOptions.join(', ')})</span>
                      <span className="font-mono tabular-nums">
                        +{formatFCFAPrint(receipt.optionsPriceFCFA)}
                      </span>
                    </div>
                  )}
                  {receipt.discountFCFA > 0 && (
                    <div className="py-3 flex justify-between items-center text-emerald-700 font-medium">
                      <span>Remise fidélité (10e lavage offert)</span>
                      <span className="font-mono tabular-nums">
                        -{formatFCFAPrint(receipt.discountFCFA)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-72 rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5">
                  <div className="flex justify-between items-center text-sm font-bold text-slate-900">
                    <span>Total Net</span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {formatFCFAPrint(receipt.totalFCFA)}
                    </span>
                  </div>
                  {receipt.isPaid ? (
                    <>
                      <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                        <span>Espèces remises</span>
                        <span>{formatFCFAPrint(receipt.cashReceivedFCFA)}</span>
                      </div>
                      <div className="flex justify-between text-slate-700 font-mono tabular-nums font-semibold">
                        <span>Monnaie rendue</span>
                        <span>{formatFCFAPrint(receipt.changeReturnedFCFA)}</span>
                      </div>
                      <div className="pt-1 text-[11px] text-slate-500">
                        Payé en espèces · Caissier : {receipt.operatorName}
                      </div>
                    </>
                  ) : (
                    <div className="text-[11px] font-semibold text-amber-700">
                      À régler en espèces au comptoir
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1">
                <div className="font-semibold text-slate-900">
                  Session : {receipt.sessionId} ({receipt.status})
                </div>
                <div className="text-slate-600">
                  Ouverte le {new Date(receipt.openedAt).toLocaleString('fr-FR')} par {receipt.openedBy}
                </div>
                {receipt.closedAt && (
                  <div className="text-slate-600">
                    Clôturée le {new Date(receipt.closedAt).toLocaleString('fr-FR')} par{' '}
                    {receipt.closedBy ?? receipt.openedBy}
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl px-4">
                <div className="py-2.5 flex justify-between">
                  <span>Fond initial</span>
                  <span className="font-mono tabular-nums">
                    {formatFCFAPrint(receipt.openingFloatFCFA)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span>Entrées espèces (Lavages)</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    +{formatFCFAPrint(receipt.totalCashInFCFA)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span>Sorties & avances</span>
                  <span className="font-mono tabular-nums text-rose-700">
                    -{formatFCFAPrint(receipt.totalCashOutFCFA)}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span>Remboursements</span>
                  <span className="font-mono tabular-nums text-amber-700">
                    -{formatFCFAPrint(receipt.totalRefundsFCFA)}
                  </span>
                </div>
                <div className="py-3 flex justify-between font-bold text-sm">
                  <span>Solde théorique tiroir</span>
                  <span className="font-mono tabular-nums">
                    {formatFCFAPrint(receipt.expectedCashFCFA)}
                  </span>
                </div>
                {typeof receipt.countedCashFCFA === 'number' && (
                  <>
                    <div className="py-2.5 flex justify-between font-semibold">
                      <span>Comptage physique</span>
                      <span className="font-mono tabular-nums">
                        {formatFCFAPrint(receipt.countedCashFCFA)}
                      </span>
                    </div>
                    <div className="py-2.5 flex justify-between font-bold">
                      <span>Écart constaté</span>
                      <span className="font-mono tabular-nums">
                        {formatFCFAPrint(receipt.varianceFCFA ?? 0)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
            <span>Paiement en espèces FCFA (XOF) uniquement</span>
            <span>IvoireWash ERP</span>
          </div>
        </div>
      </div>
    );
  }

  // Authentic Thermal Roll Paper Layout (80mm / 58mm)
  return (
    <div
      className={`mx-auto bg-[#FAF9F5] text-slate-900 rounded-lg border border-slate-300 shadow-lg font-mono leading-relaxed ${
        isNarrow ? 'max-w-[235px] p-3.5 text-[11px]' : 'max-w-[320px] p-5 text-xs'
      }`}
    >
      <div className="text-center pb-2.5 border-b border-dashed border-slate-400">
        <div className="font-bold text-sm uppercase tracking-tight">{receipt.tenantName}</div>
        <div className="font-semibold">
          {receipt.stationName} ({receipt.stationCode})
        </div>
        <div className="text-[10px] text-slate-600">{receipt.commune}</div>
      </div>

      <div className="text-center py-2 border-b border-dashed border-slate-400">
        <div className="font-bold">{receipt.documentTitle}</div>
        <div className="text-[10px] text-slate-600">{formattedDate}</div>
      </div>

      {receipt.kind === 'WASH_RECEIPT' ? (
        <>
          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between">
              <span className="text-slate-600">Ticket N°</span>
              <span className="font-bold">{receipt.ticketNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Plaque</span>
              <span className="font-bold">{receipt.licensePlate}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Véhicule</span>
              <span className="text-right truncate">{receipt.vehicleModel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Gabarit</span>
              <span>{receipt.categoryLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-600">Client</span>
              <span className="text-right truncate">{receipt.clientName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Poste</span>
              <span>{receipt.bayName}</span>
            </div>
          </div>

          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between font-semibold">
              <span>{receipt.packageName}</span>
              <span className="tabular-nums">{formatFCFAPrint(receipt.basePriceFCFA)}</span>
            </div>
            {receipt.optionsPriceFCFA > 0 && (
              <div>
                <div className="flex justify-between">
                  <span>Options</span>
                  <span className="tabular-nums">+{formatFCFAPrint(receipt.optionsPriceFCFA)}</span>
                </div>
                <div className="text-[10px] text-slate-600 pl-2">
                  {receipt.extraOptions.join(', ')}
                </div>
              </div>
            )}
            {receipt.discountFCFA > 0 && (
              <div className="flex justify-between text-emerald-800">
                <span>Fidélité 10e</span>
                <span className="tabular-nums">-{formatFCFAPrint(receipt.discountFCFA)}</span>
              </div>
            )}
          </div>

          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL NET</span>
              <span className="tabular-nums">{formatFCFAPrint(receipt.totalFCFA)}</span>
            </div>
            {receipt.isPaid ? (
              <>
                <div className="flex justify-between text-[11px]">
                  <span>Espèces remises</span>
                  <span className="tabular-nums">{formatFCFAPrint(receipt.cashReceivedFCFA)}</span>
                </div>
                <div className="flex justify-between text-[11px] font-semibold">
                  <span>Monnaie rendue</span>
                  <span className="tabular-nums">{formatFCFAPrint(receipt.changeReturnedFCFA)}</span>
                </div>
                <div className="flex justify-between text-[10px] text-slate-600 pt-1">
                  <span>Caissier</span>
                  <span>{receipt.operatorName}</span>
                </div>
              </>
            ) : (
              <div className="text-center font-bold text-[11px] pt-1">
                À PAYER EN ESPÈCES AU RETRAIT
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
          <div className="flex justify-between">
            <span>Statut</span>
            <span className="font-bold">{receipt.status}</span>
          </div>
          <div className="flex justify-between">
            <span>Fond initial</span>
            <span className="tabular-nums">{formatFCFAPrint(receipt.openingFloatFCFA)}</span>
          </div>
          <div className="flex justify-between">
            <span>Entrées lavages</span>
            <span className="tabular-nums">+{formatFCFAPrint(receipt.totalCashInFCFA)}</span>
          </div>
          <div className="flex justify-between">
            <span>Sorties caisse</span>
            <span className="tabular-nums">-{formatFCFAPrint(receipt.totalCashOutFCFA)}</span>
          </div>
          <div className="flex justify-between">
            <span>Remboursements</span>
            <span className="tabular-nums">-{formatFCFAPrint(receipt.totalRefundsFCFA)}</span>
          </div>
          <div className="pt-1.5 mt-1.5 border-t border-dashed border-slate-400 flex justify-between font-bold">
            <span>THÉORIQUE</span>
            <span className="tabular-nums">{formatFCFAPrint(receipt.expectedCashFCFA)}</span>
          </div>
          {typeof receipt.countedCashFCFA === 'number' && (
            <>
              <div className="flex justify-between font-bold">
                <span>COMPTÉ</span>
                <span className="tabular-nums">{formatFCFAPrint(receipt.countedCashFCFA)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>ÉCART</span>
                <span className="tabular-nums">{formatFCFAPrint(receipt.varianceFCFA ?? 0)}</span>
              </div>
            </>
          )}
        </div>
      )}

      <div className="pt-2.5 text-center text-[10px] text-slate-600 space-y-0.5">
        <div>Paiement en espèces FCFA uniquement</div>
        <div className="font-bold text-slate-900">Merci de votre confiance !</div>
      </div>
    </div>
  );
};

export const ReceiptExportModal: React.FC<ReceiptExportModalProps> = ({ receipt, onClose }) => {
  const [format, setFormat] = useState<ReceiptFormat>('thermal-80');
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    const filename = exportReceiptToPDF(receipt, format);
    setDownloadedFile(filename);
  };

  const printPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <div
            id="washflow-print-portal"
            className={`hidden print-target-${format}`}
            aria-hidden="true"
          >
            <ReceiptPaperContent receipt={receipt} format={format} />
          </div>,
          document.body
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
            {/* Format Switcher */}
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub">
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setFormat(opt.id);
                      setDownloadedFile(null);
                    }}
                    className={`relative min-h-[44px] px-2.5 py-2 rounded-lg text-center transition-colors cursor-pointer ${
                      active
                        ? 'text-cyan-700 dark:text-cyan-300'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="receipt-format-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-[#182234] border border-cyan-500/35 shadow-[0_6px_14px_-4px_rgba(6,182,212,0.45)]"
                      />
                    )}
                    <span className="relative z-10 block text-xs font-semibold whitespace-nowrap">
                      {opt.label}
                    </span>
                    <span className="relative z-10 hidden sm:block text-[10px] opacity-75">
                      {opt.hint}
                    </span>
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

            {/* Paper Preview Container */}
            <div className="rounded-2xl bg-slate-200/70 dark:bg-[#080B11] border border-slate-200 dark:border-white/[0.06] p-4 sm:p-6">
              <ReceiptPaperContent receipt={receipt} format={format} />
            </div>
          </div>

          <div className="px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-white/[0.08] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 bg-slate-50/70 dark:bg-[#0E141F]">
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] px-4 rounded-xl erp-surface-sub bg-white dark:bg-[#162032] text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4 text-cyan-500" />
              <span>Imprimer ({format === 'a4-pdf' ? 'A4' : 'Thermique'})</span>
            </motion.button>

            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={handleDownloadPDF}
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
