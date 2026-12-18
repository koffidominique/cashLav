import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, FileDown, Printer } from 'lucide-react';
import {
  buildWashReceiptData,
  exportReceiptToPDFAsync,
  type ReceiptDocumentData,
  type ReceiptFormat,
} from '../../../lib/receiptExport.ts';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { formatFCFA, type WashTicket, type WorkspaceSnapshot } from '../../../types/erp.ts';

interface CheckoutSuccessProps {
  ticket: WashTicket;
  workspace: WorkspaceSnapshot;
  stationName: string;
  commune: string;
  cashInput: number;
  changeDue: number;
  onClose: () => void;
  onOpenReceiptPreview: (receipt: ReceiptDocumentData) => void;
}

export const QueuedCheckoutSuccessView: React.FC<CheckoutSuccessProps> = ({
  ticket,
  workspace,
  cashInput,
  changeDue,
  onClose,
  onOpenReceiptPreview,
}) => (
  <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4">
    <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-4 text-xs text-amber-700 dark:text-amber-300 space-y-1">
      <div className="font-semibold">En attente de synchronisation serveur</div>
      <p>
        L’encaissement est sécurisé localement dans IndexedDB avec clé d’idempotence unique. Il ne figurera au grand livre officiel qu’après validation serveur.
      </p>
    </div>

    <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 font-mono text-xs space-y-2">
      <div className="flex justify-between">
        <span className="text-slate-500">Ticket</span>
        <span className="text-slate-900 dark:text-white">{ticket.ticketNumber}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-500">Total dû</span>
        <span className="font-bold text-slate-900 dark:text-white">{formatFCFA(ticket.totalFCFA)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-500">Espèces reçues</span>
        <span className="text-slate-900 dark:text-white">{formatFCFA(cashInput)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-slate-500">Monnaie rendue</span>
        <span className="text-cyan-500 font-semibold">{formatFCFA(changeDue)}</span>
      </div>
    </div>

    <div className="flex flex-wrap gap-2.5">
      <motion.button
        whileTap={BUTTON_TAP}
        type="button"
        onClick={() => {
          const receipt = buildWashReceiptData(ticket, workspace);
          receipt.isPaid = false;
          receipt.cashReceivedFCFA = cashInput;
          receipt.changeReturnedFCFA = changeDue;
          onClose();
          onOpenReceiptPreview(receipt);
        }}
        className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl erp-surface-sub text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap px-3"
      >
        <Printer className="w-4 h-4 text-cyan-500" />
        <span>Ticket provisoire</span>
      </motion.button>
      <motion.button
        whileHover={BUTTON_HOVER}
        whileTap={BUTTON_TAP}
        type="button"
        onClick={onClose}
        className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-semibold cursor-pointer px-5"
      >
        <CheckCircle2 className="w-4 h-4" />
        <span>Terminer</span>
      </motion.button>
    </div>
  </motion.div>
);

export const PaidCheckoutSuccessView: React.FC<CheckoutSuccessProps> = ({
  ticket,
  workspace,
  stationName,
  commune,
  cashInput,
  changeDue,
  onClose,
  onOpenReceiptPreview,
}) => {
  const [receiptFormat, setReceiptFormat] = useState<ReceiptFormat>('thermal-80');
  const [exportedFile, setExportedFile] = useState<string | null>(null);

  const buildPaidReceipt = () => {
    const receipt = buildWashReceiptData(
      { ...ticket, status: 'PAYE_ESPECES', paidAt: new Date().toISOString() },
      workspace,
    );
    receipt.isPaid = true;
    receipt.cashReceivedFCFA = cashInput;
    receipt.changeReturnedFCFA = changeDue;
    return receipt;
  };

  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="space-y-4">
      <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 font-mono text-xs space-y-2">
        <div className="text-center pb-2 border-b border-dashed border-slate-300 dark:border-white/15">
          <div className="font-sans font-bold text-sm text-slate-900 dark:text-white">{stationName}</div>
          <div className="text-slate-500 dark:text-slate-400">{commune}</div>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Ticket</span>
          <span className="text-slate-900 dark:text-white">{ticket.ticketNumber}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Véhicule</span>
          <span className="text-slate-900 dark:text-white">{ticket.licensePlate} ({ticket.vehicleModel})</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Prestation</span>
          <span className="text-slate-900 dark:text-white">{ticket.packageName}</span>
        </div>
        <div className="flex justify-between pt-2 border-t border-dashed border-slate-300 dark:border-white/15 font-bold text-sm">
          <span className="text-slate-900 dark:text-white">Total payé (Espèces)</span>
          <span className="text-emerald-500">{formatFCFA(ticket.totalFCFA)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Billet remis</span>
          <span className="text-slate-900 dark:text-white">{formatFCFA(cashInput)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Monnaie rendue</span>
          <span className="text-cyan-500 font-semibold">{formatFCFA(changeDue)}</span>
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub">
          {([
            { id: 'thermal-80', label: 'Thermique 80mm' },
            { id: 'thermal-58', label: 'Thermique 58mm' },
            { id: 'a4-pdf', label: 'PDF Client A4' },
          ] as const).map((fmt) => (
            <button
              key={fmt.id}
              type="button"
              onClick={() => { setReceiptFormat(fmt.id); setExportedFile(null); }}
              className={`min-h-[36px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap px-2 ${
                receiptFormat === fmt.id
                  ? 'bg-white dark:bg-[#182234] text-cyan-600 dark:text-cyan-300 border border-cyan-500/35 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        {exportedFile && (
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-3 py-2 text-[11px] text-emerald-500 font-medium">
            Téléchargé : {exportedFile}
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={() => { onClose(); onOpenReceiptPreview(buildPaidReceipt()); }}
            className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl erp-surface-sub text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap px-3"
          >
            <Printer className="w-4 h-4 text-cyan-500" />
            <span>Aperçu / Imprimer</span>
          </motion.button>
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            onClick={() => { void exportReceiptToPDFAsync(buildPaidReceipt(), receiptFormat).then(setExportedFile); }}
            className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl erp-surface-sub bg-slate-100 dark:bg-[#182234] text-xs sm:text-sm font-semibold text-slate-900 dark:text-white cursor-pointer whitespace-nowrap px-3"
          >
            <FileDown className="w-4 h-4 text-emerald-500" />
            <span>Exporter PDF</span>
          </motion.button>
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-cyan cursor-pointer px-5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>Terminer</span>
          </motion.button>
        </div>
      </div>
    </motion.div>
  );
};
