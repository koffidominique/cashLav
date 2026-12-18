import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, Download, FileDown, FileSpreadsheet, RotateCcw, Search } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import type { Station } from '../../../types/erp.ts';

interface CashClosuresFiltersProps {
  stations: Station[];
  canMultiStation: boolean;
  stationFilter: string;
  onChangeStation: (value: string) => void;
  dateFrom: string;
  onChangeDateFrom: (value: string) => void;
  dateTo: string;
  onChangeDateTo: (value: string) => void;
  statusFilter: 'CLOTUREE' | 'ALL' | 'OUVERTE';
  onChangeStatus: (value: 'CLOTUREE' | 'ALL' | 'OUVERTE') => void;
  onlyVariance: boolean;
  onChangeOnlyVariance: (value: boolean) => void;
  searchQuery: string;
  onChangeSearch: (value: string) => void;
  hasItems: boolean;
  exportNotice: string;
  onDismissNotice: () => void;
  errorMsg: string;
  onApplyPreset: (days: number | 'ALL') => void;
  onResetFilters: () => void;
  onExportCSV: () => void;
  onExportPDF: () => void;
}

export const CashClosuresFilters: React.FC<CashClosuresFiltersProps> = ({
  stations,
  canMultiStation,
  stationFilter,
  onChangeStation,
  dateFrom,
  onChangeDateFrom,
  dateTo,
  onChangeDateTo,
  statusFilter,
  onChangeStatus,
  onlyVariance,
  onChangeOnlyVariance,
  searchQuery,
  onChangeSearch,
  hasItems,
  exportNotice,
  onDismissNotice,
  errorMsg,
  onApplyPreset,
  onResetFilters,
  onExportCSV,
  onExportPDF,
}) => {
  return (
    <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Historique & Clôtures de caisse journalières
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audit des clôtures Z passées, contrôle du billetage CFA et export récapitulatif pour le gérant
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            disabled={!hasItems}
            onClick={onExportCSV}
            className="min-h-[40px] px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>Export CSV (Excel)</span>
          </motion.button>

          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            disabled={!hasItems}
            onClick={onExportPDF}
            className="min-h-[40px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            <span>Export PDF Gérant</span>
          </motion.button>
        </div>
      </div>

      <AnimatePresence>
        {exportNotice && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2">
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{exportNotice}</span>
            </span>
            <button type="button" onClick={onDismissNotice} className="text-[11px] hover:underline cursor-pointer">
              Fermer
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {errorMsg && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-500">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Du (date)
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => onChangeDateFrom(e.target.value)}
              aria-label="Date de début"
              className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-8 pr-2.5 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Au (date)
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => onChangeDateTo(e.target.value)}
              aria-label="Date de fin"
              className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-8 pr-2.5 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Périmètre station
          </label>
          <select
            value={stationFilter}
            disabled={!canMultiStation}
            onChange={(e) => onChangeStation(e.target.value)}
            className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white disabled:opacity-60"
          >
            {canMultiStation && <option value="ALL">Toutes les stations ({stations.length})</option>}
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.code})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Statut session
          </label>
          <select
            value={statusFilter}
            onChange={(e) => onChangeStatus(e.target.value as 'CLOTUREE' | 'ALL' | 'OUVERTE')}
            className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
          >
            <option value="CLOTUREE">Clôturées Z</option>
            <option value="ALL">Toutes (Z + ouvertes)</option>
            <option value="OUVERTE">En cours</option>
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            Recherche opérateur / session
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Gérant, caissier, station..."
              className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-8 pr-3 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: '7 jours', val: 7 as const },
            { label: '30 jours', val: 30 as const },
            { label: 'Tout l’historique', val: 'ALL' as const },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onApplyPreset(preset.val)}
              className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-cyan-500 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
          {(dateFrom || dateTo || searchQuery || onlyVariance) && (
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Réinitialiser</span>
            </button>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyVariance}
            onChange={(e) => onChangeOnlyVariance(e.target.checked)}
            className="rounded accent-amber-500"
          />
          <span>Afficher uniquement les clôtures avec écart</span>
        </label>
      </div>
    </section>
  );
};
