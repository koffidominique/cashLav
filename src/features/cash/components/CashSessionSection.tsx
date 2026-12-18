import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, Printer, RotateCcw, Unlock } from 'lucide-react';
import { buildClosureReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../../../lib/motion.ts';
import {
  formatFCFA,
  type CashDenominationCount,
  type CashSession,
  type Station,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';
import { CFA_DENOM_FIELDS } from '../utils/cashCalculations.ts';
import { CashVarianceBanner } from './CashVarianceBanner.tsx';

const FLOAT_PRESETS = [25000, 40000, 50000, 100000];

interface CashSessionSectionProps {
  workspace: WorkspaceSnapshot;
  openSession: CashSession | undefined;
  activeStation: Station | undefined;
  isOnline: boolean;
  busy: boolean;
  floatInput: number;
  showCloseBox: boolean;
  denoms: CashDenominationCount;
  countedFromDenoms: number;
  onFloatChange: (v: number) => void;
  onToggleCloseBox: () => void;
  onUpdateDenom: (key: keyof CashDenominationCount, raw: string) => void;
  onStepDenom: (key: keyof CashDenominationCount, delta: number) => void;
  onResetDenoms: () => void;
  onOpen: (e: React.FormEvent) => void;
  onClose: (e: React.FormEvent) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}

export const CashSessionSection: React.FC<CashSessionSectionProps> = ({
  workspace, openSession, activeStation, isOnline, busy, floatInput, showCloseBox, denoms,
  countedFromDenoms, onFloatChange, onToggleCloseBox, onUpdateDenom, onStepDenom,
  onResetDenoms, onOpen, onClose, onOpenReceipt,
}) => {
  if (!openSession) {
    return (
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Caisse espèces fermée · {activeStation?.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Saisissez le fond de caisse initial pour ouvrir une session irréversible sur cette station.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {FLOAT_PRESETS.map((preset) => (
                <button
                  key={preset} type="button" onClick={() => onFloatChange(preset)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer ${
                    floatInput === preset
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {formatFCFA(preset)}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={onOpen} className="flex flex-wrap items-center gap-3">
            <input
              type="number" min={0} step={500}
              aria-label="Fond de caisse initial en FCFA"
              value={floatInput}
              onChange={(e) => onFloatChange(Math.max(0, Math.round(Number(e.target.value))))}
              className="min-h-[44px] w-44 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
            <motion.button
              whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="submit" disabled={busy || !isOnline}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-sm font-semibold erp-cta-emerald inline-flex items-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>Ouvrir la caisse</span>
            </motion.button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Caisse espèces · {activeStation?.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ouverte à {new Date(openSession.openedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} par {openSession.openedBy} · Solde recalculé depuis le grand livre
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="button"
            onClick={() => onOpenReceipt(buildClosureReceiptData(openSession, workspace))}
            className="min-h-[44px] px-3.5 rounded-xl erp-surface-sub text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-cyan-500" />
            <span>Ticket Z provisoire</span>
          </motion.button>
          <motion.button
            whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="button" disabled={!isOnline}
            onClick={onToggleCloseBox}
            className="min-h-[44px] px-4 rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            <span>Clôture Z (Billetage CFA)</span>
          </motion.button>
        </div>
      </div>

      <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="visible" className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          { label: 'Fond initial', val: formatFCFA(openSession.openingFloatFCFA), tone: 'text-slate-900 dark:text-white' },
          { label: 'Entrées lavages', val: `+${formatFCFA(openSession.totalCashInFCFA)}`, tone: 'text-emerald-500' },
          { label: 'Sorties & avances', val: `-${formatFCFA(openSession.totalCashOutFCFA)}`, tone: 'text-rose-500' },
          { label: 'Remboursements', val: `-${formatFCFA(openSession.totalRefundsFCFA)}`, tone: 'text-amber-500' },
        ].map((card) => (
          <motion.div key={card.label} variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">{card.label}</div>
            <div className={`mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums ${card.tone}`}>{card.val}</div>
          </motion.div>
        ))}
        <motion.div variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="col-span-2 lg:col-span-1 rounded-xl bg-cyan-500/12 border border-cyan-500/35 shadow-[0_12px_26px_-10px_rgba(6,182,212,0.4)] p-4">
          <div className="text-xs text-cyan-700 dark:text-cyan-300">Tiroir théorique</div>
          <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatFCFA(openSession.expectedCashFCFA)}
          </div>
        </motion.div>
      </motion.div>

      <AnimatePresence>
        {showCloseBox && (
          <motion.form
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
            exit={{ opacity: 0, y: -8, scale: 0.985, transition: { duration: 0.16 } }}
            onSubmit={onClose}
            className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Comptage physique par coupure FCFA</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Indiquez le nombre de billets présents dans le tiroir pour verrouiller la clôture Z</p>
              </div>
              <button type="button" onClick={onResetDenoms} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-cyan-500 cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" /><span>Réinitialiser</span>
              </button>
            </div>

            <CashVarianceBanner countedFCFA={countedFromDenoms} expectedFCFA={openSession.expectedCashFCFA} />

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {CFA_DENOM_FIELDS.map((field) => {
                const delta = field.key === 'coins' ? 500 : 1;
                return (
                  <div key={field.key}>
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{field.label}</label>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => onStepDenom(field.key, -delta)} className="min-h-[42px] px-2 rounded-lg bg-white dark:bg-[#131A26] erp-surface-sub text-xs font-bold text-slate-500 cursor-pointer">–</button>
                      <input
                        type="number" min={0} step={field.key === 'coins' ? 50 : 1}
                        value={denoms[field.key]}
                        onChange={(e) => onUpdateDenom(field.key, e.target.value)}
                        className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-2.5 text-center text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                      />
                      <button type="button" onClick={() => onStepDenom(field.key, delta)} className="min-h-[42px] px-2 rounded-lg bg-white dark:bg-[#131A26] erp-surface-sub text-xs font-bold text-cyan-500 cursor-pointer">+</button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
              <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                Total compté : <strong className="text-slate-900 dark:text-white">{formatFCFA(countedFromDenoms)}</strong> ·
                Théorique : <strong className="text-slate-900 dark:text-white">{formatFCFA(openSession.expectedCashFCFA)}</strong>
              </div>
              <motion.button
                whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="submit" disabled={busy || !isOnline}
                className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer whitespace-nowrap"
              >
                Valider clôture Z irréversible
              </motion.button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </section>
  );
};
