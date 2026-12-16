import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  FileDown,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { fetchCashClosuresHistory, type SessionContext } from '../lib/api.ts';
import {
  buildClosureReceiptData,
  exportClosuresSummaryCSV,
  exportClosuresSummaryPDF,
  type ReceiptDocumentData,
} from '../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  type CashClosureHistoryItem,
  type CashClosuresHistoryResponse,
  type CashLedgerEntry,
  type UserRole,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface CashClosuresHistoryPanelProps {
  workspace: WorkspaceSnapshot;
  sessionCtx: SessionContext;
  actorRole: UserRole;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}

const ENTRY_TYPE_LABELS: Record<CashLedgerEntry['entryType'], string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export const CashClosuresHistoryPanel: React.FC<CashClosuresHistoryPanelProps> = ({
  workspace,
  sessionCtx,
  actorRole,
  onOpenReceipt,
}) => {
  const isOnline = useOnlineStatus();
  const canMultiStation = actorRole !== 'CASHIER';

  const [stationFilter, setStationFilter] = useState<string>(
    canMultiStation ? 'ALL' : workspace.activeStationId
  );
  const [dateFrom, setDateFrom] = useState<string>(() => isoDateDaysAgo(30));
  const [dateTo, setDateTo] = useState<string>(() => isoDateDaysAgo(0));
  const [statusFilter, setStatusFilter] = useState<'CLOTUREE' | 'ALL' | 'OUVERTE'>('CLOTUREE');
  const [onlyVariance, setOnlyVariance] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [history, setHistory] = useState<CashClosuresHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState('');

  useEffect(() => {
    if (!canMultiStation) {
      setStationFilter(workspace.activeStationId);
    }
  }, [canMultiStation, workspace.activeStationId]);

  const buildLocalFallback = useCallback((): CashClosuresHistoryResponse => {
    const station = workspace.stations.find((s) => s.id === workspace.activeStationId);
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00.000`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const items: CashClosureHistoryItem[] = workspace.cashSessions
      .filter((s) => statusFilter === 'ALL' || s.status === statusFilter)
      .filter((s) => {
        const ts = new Date(s.closedAt ?? s.openedAt).getTime();
        if (fromMs !== null && Number.isFinite(fromMs) && ts < fromMs) return false;
        if (toMs !== null && Number.isFinite(toMs) && ts > toMs) return false;
        if (onlyVariance && (s.varianceFCFA ?? 0) === 0) return false;
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.closedAt ?? b.openedAt).getTime() -
          new Date(a.closedAt ?? a.openedAt).getTime()
      )
      .map((s) => {
        const entries = workspace.cashLedger.filter((e) => e.sessionId === s.id);
        return {
          session: s,
          stationName: station?.name ?? 'Station',
          stationCode: station?.code ?? 'ST',
          commune: station?.commune ?? '',
          paidTicketsCount: entries.filter((e) => e.entryType === 'PAYMENT_IN').length,
          entriesCount: entries.length,
          entries,
        };
      });

    const totals = items.reduce(
      (acc, item) => {
        acc.sessionsCount += 1;
        if (item.session.status === 'CLOTUREE') acc.closedCount += 1;
        acc.openingFloatFCFA += item.session.openingFloatFCFA;
        acc.totalCashInFCFA += item.session.totalCashInFCFA;
        acc.totalCashOutFCFA += item.session.totalCashOutFCFA;
        acc.totalRefundsFCFA += item.session.totalRefundsFCFA;
        acc.expectedCashFCFA += item.session.expectedCashFCFA;
        acc.countedCashFCFA +=
          typeof item.session.countedCashFCFA === 'number'
            ? item.session.countedCashFCFA
            : item.session.expectedCashFCFA;
        acc.varianceFCFA += item.session.varianceFCFA ?? 0;
        return acc;
      },
      {
        sessionsCount: 0,
        closedCount: 0,
        openingFloatFCFA: 0,
        totalCashInFCFA: 0,
        totalCashOutFCFA: 0,
        totalRefundsFCFA: 0,
        expectedCashFCFA: 0,
        countedCashFCFA: 0,
        varianceFCFA: 0,
      }
    );

    return {
      scope: 'station',
      dateFrom,
      dateTo,
      totals,
      items,
    };
  }, [workspace, dateFrom, dateTo, statusFilter, onlyVariance]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (!isOnline) {
        setHistory(buildLocalFallback());
        return;
      }
      const res = await fetchCashClosuresHistory(sessionCtx, {
        stationId: stationFilter,
        dateFrom,
        dateTo,
        status: statusFilter,
        onlyVariance,
      });
      setHistory(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de charger l’historique des clôtures.'
      );
      setHistory(buildLocalFallback());
    } finally {
      setLoading(false);
    }
  }, [
    isOnline,
    sessionCtx,
    stationFilter,
    dateFrom,
    dateTo,
    statusFilter,
    onlyVariance,
    buildLocalFallback,
  ]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, workspace.cashSessions.length, workspace.cashLedger.length]);

  const filteredItems = useMemo(() => {
    const items = history?.items ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.stationName.toLowerCase().includes(q) ||
        item.stationCode.toLowerCase().includes(q) ||
        item.session.id.toLowerCase().includes(q) ||
        item.session.openedBy.toLowerCase().includes(q) ||
        (item.session.closedBy ?? '').toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  const filteredTotals = useMemo(() => {
    return filteredItems.reduce(
      (acc, item) => {
        const s = item.session;
        acc.sessionsCount += 1;
        if (s.status === 'CLOTUREE') acc.closedCount += 1;
        acc.openingFloatFCFA += s.openingFloatFCFA;
        acc.totalCashInFCFA += s.totalCashInFCFA;
        acc.totalCashOutFCFA += s.totalCashOutFCFA;
        acc.totalRefundsFCFA += s.totalRefundsFCFA;
        acc.expectedCashFCFA += s.expectedCashFCFA;
        acc.countedCashFCFA +=
          typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
        acc.varianceFCFA += s.varianceFCFA ?? 0;
        return acc;
      },
      {
        sessionsCount: 0,
        closedCount: 0,
        openingFloatFCFA: 0,
        totalCashInFCFA: 0,
        totalCashOutFCFA: 0,
        totalRefundsFCFA: 0,
        expectedCashFCFA: 0,
        countedCashFCFA: 0,
        varianceFCFA: 0,
      }
    );
  }, [filteredItems]);

  const exportPayload: CashClosuresHistoryResponse = useMemo(
    () => ({
      scope: stationFilter === 'ALL' ? 'ALL' : 'station',
      dateFrom,
      dateTo,
      totals: filteredTotals,
      items: filteredItems,
    }),
    [stationFilter, dateFrom, dateTo, filteredTotals, filteredItems]
  );

  const scopeLabel = useMemo(() => {
    if (stationFilter === 'ALL') {
      return `Réseau complet (${workspace.stations.length} stations)`;
    }
    const st = workspace.stations.find((s) => s.id === stationFilter);
    return st ? `${st.name} (${st.code})` : 'Station active';
  }, [stationFilter, workspace.stations]);

  const handleExportPDF = () => {
    if (filteredItems.length === 0) return;
    void exportClosuresSummaryPDF(exportPayload, workspace.tenant.name, scopeLabel).then((file) => {
      setExportNotice(`Récapitulatif PDF gérant téléchargé : ${file}`);
    });
  };

  const handleExportCSV = () => {
    if (filteredItems.length === 0) return;
    const file = exportClosuresSummaryCSV(exportPayload);
    setExportNotice(`Export CSV gérant téléchargé : ${file}`);
  };

  const applyDatePreset = (days: number | 'ALL') => {
    if (days === 'ALL') {
      setDateFrom('');
      setDateTo('');
    } else {
      setDateFrom(isoDateDaysAgo(days));
      setDateTo(isoDateDaysAgo(0));
    }
  };

  return (
    <div className="space-y-6">
      {/* Manager Controls & Date Search */}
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
              disabled={filteredItems.length === 0}
              onClick={handleExportCSV}
              className="min-h-[40px] px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
              <span>Export CSV (Excel)</span>
            </motion.button>

            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="button"
              disabled={filteredItems.length === 0}
              onClick={handleExportPDF}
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
              <button
                type="button"
                onClick={() => setExportNotice('')}
                className="text-[11px] hover:underline cursor-pointer"
              >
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

        {/* Filter Grid */}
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
                onChange={(e) => setDateFrom(e.target.value)}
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
                onChange={(e) => setDateTo(e.target.value)}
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
              onChange={(e) => setStationFilter(e.target.value)}
              className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white disabled:opacity-60"
            >
              {canMultiStation && (
                <option value="ALL">Toutes les stations ({workspace.stations.length})</option>
              )}
              {workspace.stations.map((st) => (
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
              onChange={(e) => setStatusFilter(e.target.value as 'CLOTUREE' | 'ALL' | 'OUVERTE')}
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
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Gérant, caissier, station..."
                className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-8 pr-3 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        {/* Quick Date Presets & Variance Toggle */}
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
                onClick={() => applyDatePreset(preset.val)}
                className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-cyan-500 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
            {(dateFrom || dateTo || searchQuery || onlyVariance) && (
              <button
                type="button"
                onClick={() => {
                  applyDatePreset('ALL');
                  setSearchQuery('');
                  setOnlyVariance(false);
                }}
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
              onChange={(e) => setOnlyVariance(e.target.checked)}
              className="rounded accent-amber-500"
            />
            <span>Afficher uniquement les clôtures avec écart</span>
          </label>
        </div>
      </section>

      {/* Manager Summary KPI Strip */}
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-5 gap-3.5"
      >
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Sessions listées</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {filteredTotals.sessionsCount}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            dont {filteredTotals.closedCount} clôturée{filteredTotals.closedCount > 1 ? 's' : ''} Z
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Total entrées espèces</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-500">
            +{formatFCFA(filteredTotals.totalCashInFCFA)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            Fonds init. {formatFCFA(filteredTotals.openingFloatFCFA)}
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Sorties & remboursements</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-500">
            -{formatFCFA(filteredTotals.totalCashOutFCFA + filteredTotals.totalRefundsFCFA)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            Remb. {formatFCFA(filteredTotals.totalRefundsFCFA)}
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Compté physique cumulé</div>
          <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
            {formatFCFA(filteredTotals.countedCashFCFA)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500">
            Théorique {formatFCFA(filteredTotals.expectedCashFCFA)}
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="col-span-2 lg:col-span-1 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Écart cumulé caisse</div>
          <div
            className={`mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums ${
              filteredTotals.varianceFCFA === 0
                ? 'text-emerald-500'
                : filteredTotals.varianceFCFA < 0
                  ? 'text-rose-500'
                  : 'text-amber-500'
            }`}
          >
            {filteredTotals.varianceFCFA > 0 ? '+' : ''}
            {formatFCFA(filteredTotals.varianceFCFA)}
          </div>
          <div className="text-[11px] text-slate-500">
            {filteredTotals.varianceFCFA === 0 ? 'Équilibre parfait' : 'À contrôler'}
          </div>
        </motion.div>
      </motion.div>

      {/* Closures Table */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
        {loading ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-slate-100 dark:bg-white/[0.04] animate-pulse"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Aucune clôture de caisse trouvée sur cette plage de dates.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Élargissez la recherche par date ou sélectionnez « Tout l’historique ».
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Date & Horaires</th>
                  <th className="py-2.5 pr-3 font-medium">Station</th>
                  <th className="py-2.5 pr-3 font-medium">Responsable</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Entrées</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Sorties</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Théorique</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Compté</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Écart</th>
                  <th className="py-2.5 text-right font-medium">Audit & Export</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {filteredItems.map((item) => {
                  const s = item.session;
                  const isExpanded = expandedSessionId === s.id;
                  const variance = s.varianceFCFA ?? 0;
                  const outTotal = s.totalCashOutFCFA + s.totalRefundsFCFA;
                  const refDate = s.closedAt ?? s.openedAt;

                  return (
                    <React.Fragment key={s.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {new Date(refDate).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                            })}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {new Date(s.openedAt).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {' → '}
                            {s.closedAt
                              ? new Date(s.closedAt).toLocaleTimeString('fr-FR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : 'En cours'}
                          </div>
                        </td>

                        <td className="py-3 pr-3">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {item.stationName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.stationCode} · {item.paidTicketsCount} lavage
                            {item.paidTicketsCount > 1 ? 's' : ''}
                          </div>
                        </td>

                        <td className="py-3 pr-3">
                          <div className="text-slate-800 dark:text-slate-200">
                            {s.closedBy ?? s.openedBy}
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              s.status === 'CLOTUREE' ? 'text-emerald-500' : 'text-cyan-500'
                            }`}
                          >
                            {s.status === 'CLOTUREE' ? 'Clôture Z validée' : 'Session ouverte'}
                          </div>
                        </td>

                        <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-emerald-500 whitespace-nowrap">
                          +{formatFCFA(s.totalCashInFCFA)}
                        </td>

                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-rose-500 whitespace-nowrap">
                          -{formatFCFA(outTotal)}
                        </td>

                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatFCFA(s.expectedCashFCFA)}
                        </td>

                        <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {typeof s.countedCashFCFA === 'number'
                            ? formatFCFA(s.countedCashFCFA)
                            : '—'}
                        </td>

                        <td
                          className={`py-3 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            s.status !== 'CLOTUREE'
                              ? 'text-slate-400'
                              : variance === 0
                                ? 'text-emerald-500'
                                : variance < 0
                                  ? 'text-rose-500'
                                  : 'text-amber-500'
                          }`}
                        >
                          {s.status === 'CLOTUREE' ? (
                            <span className="inline-flex items-center gap-1">
                              {variance !== 0 && <AlertTriangle className="w-3 h-3" />}
                              <span>
                                {variance > 0 ? '+' : ''}
                                {formatFCFA(variance)}
                              </span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <motion.button
                              whileTap={BUTTON_TAP}
                              type="button"
                              onClick={() =>
                                setExpandedSessionId(isExpanded ? null : s.id)
                              }
                              className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>Détails ({item.entriesCount})</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </motion.button>
                            <motion.button
                              whileTap={BUTTON_TAP}
                              type="button"
                              onClick={() =>
                                onOpenReceipt(buildClosureReceiptData(s, workspace))
                              }
                              title="Imprimer / Exporter Ticket Z"
                              className="min-h-[32px] px-2.5 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Ticket Z</span>
                            </motion.button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr>
                          <td colSpan={9} className="bg-slate-50/75 dark:bg-[#0B0F17]/75 px-4 py-4">
                            <motion.div
                              initial={{ opacity: 0, y: -6 }}
                              animate={{
                                opacity: 1,
                                y: 0,
                                transition: { duration: 0.2, ease: EASE_OUT_EXPO },
                              }}
                              transition={SPRING_SNAPPY}
                              className="grid grid-cols-1 lg:grid-cols-12 gap-4"
                            >
                              {/* Billetage CFA Breakdown */}
                              <div className="lg:col-span-4 space-y-2">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                  Billetage CFA déclaré à la clôture
                                </div>
                                {s.denominations ? (
                                  <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-[11px] font-mono tabular-nums">
                                    {[
                                      { label: 'Billets 10 000 F', qty: s.denominations.b10000, unit: 10000 },
                                      { label: 'Billets 5 000 F', qty: s.denominations.b5000, unit: 5000 },
                                      { label: 'Billets 2 000 F', qty: s.denominations.b2000, unit: 2000 },
                                      { label: 'Billets 1 000 F', qty: s.denominations.b1000, unit: 1000 },
                                      { label: 'Billets 500 F', qty: s.denominations.b500, unit: 500 },
                                    ].map((d) => (
                                      <div key={d.label} className="py-1.5 flex items-center justify-between">
                                        <span className="text-slate-600 dark:text-slate-300">
                                          {d.label} × {d.qty}
                                        </span>
                                        <span className="font-semibold text-slate-900 dark:text-white">
                                          {formatFCFA(d.qty * d.unit)}
                                        </span>
                                      </div>
                                    ))}
                                    <div className="py-1.5 flex items-center justify-between">
                                      <span className="text-slate-600 dark:text-slate-300">Pièces diverses</span>
                                      <span className="font-semibold text-slate-900 dark:text-white">
                                        {formatFCFA(s.denominations.coins)}
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-[11px] text-slate-500">
                                    Session ouverte : billetage non encore saisi.
                                  </p>
                                )}
                              </div>

                              {/* Session Ledger Entries */}
                              <div className="lg:col-span-8 space-y-2">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                  Écritures du grand livre de cette session ({item.entries.length})
                                </div>
                                <div className="max-h-52 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/[0.06] text-[11px]">
                                  {item.entries.map((entry) => (
                                    <div
                                      key={entry.id}
                                      className="py-1.5 flex items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0">
                                        <span
                                          className={`font-medium mr-2 ${
                                            entry.entryType === 'PAYMENT_IN'
                                              ? 'text-emerald-500'
                                              : entry.entryType === 'REFUND_OUT'
                                                ? 'text-amber-500'
                                                : entry.entryType === 'EXPENSE_OUT'
                                                  ? 'text-rose-500'
                                                  : 'text-cyan-500'
                                          }`}
                                        >
                                          {ENTRY_TYPE_LABELS[entry.entryType]}
                                        </span>
                                        <span className="text-slate-800 dark:text-slate-200">
                                          {entry.reason}
                                        </span>
                                        <span className="text-slate-400 ml-2 font-mono">
                                          · {new Date(entry.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                      </div>
                                      <span
                                        className={`font-mono tabular-nums font-semibold shrink-0 ${
                                          entry.direction === 'IN' ? 'text-emerald-500' : 'text-rose-500'
                                        }`}
                                      >
                                        {entry.direction === 'IN' ? '+' : '-'}
                                        {formatFCFA(entry.amountFCFA)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </motion.div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
