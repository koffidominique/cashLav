import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Banknote, Car, Plus, ShieldCheck, TrendingUp } from 'lucide-react';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  CARD_TAP,
  EASE_OUT_EXPO,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  formatInventoryQty,
  TICKET_STATUS_LABELS,
  VEHICLE_CATEGORY_LABELS,
  type AnalyticsOverview,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';
import { InteractiveCharts } from './InteractiveCharts.tsx';

interface DashboardViewProps {
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  queuedTicketIds?: Set<string>;
  period: 'today' | '7d' | '30d';
  onPeriodChange: (p: 'today' | '7d' | '30d') => void;
  scope: 'station' | 'ALL';
  onScopeChange: (s: 'station' | 'ALL') => void;
  onSelectStation: (stationId: string) => void;
  onOpenNewTicket: () => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onNavigate: (tab: 'bays' | 'cash' | 'inventory') => void;
}

function formatElapsed(isoStart?: string, nowMs = Date.now()): string {
  if (!isoStart) return '00:00';
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoStart).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  analytics,
  queuedTicketIds,
  period,
  onPeriodChange,
  scope,
  onScopeChange,
  onSelectStation,
  onOpenNewTicket,
  onOpenCheckout,
  onNavigate,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const kpis = analytics?.kpis;
  const activeWashTickets = workspace.tickets.filter(
    (t) => t.status === 'EN_LAVAGE' || t.status === 'FINITION' || t.status === 'PRET_A_ENCAISSER'
  );
  const lowStockItems = workspace.inventory.filter(
    (i) => i.quantityMilli <= i.minThresholdMilli
  );

  return (
    <div className="space-y-6">
      {/* Server-Authoritative KPI Strip with Stagger & Hover Elevation */}
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Encaissements espèces</span>
            <TrendingUp className="w-4 h-4 text-cyan-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? formatFCFA(kpis.cashCollectedFCFA) : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Remb. -{formatFCFA(kpis?.refundedFCFA ?? 0)} · {kpis?.paidTicketsCount ?? 0} tickets
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Résultat net caisse</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? formatFCFA(kpis.netCashResultFCFA) : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Dépenses -{formatFCFA(kpis?.expensesFCFA ?? 0)} · Marge est. {formatFCFA(kpis?.estimatedMarginFCFA ?? 0)}
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Baies & file ({scope === 'ALL' ? 'Réseau' : 'Station'})</span>
            <Car className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? `${kpis.activeBaysCount} / ${kpis.totalBaysCount} baies` : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {kpis?.waitingQueueCount ?? 0} en attente · {kpis?.readyToPayCount ?? 0} à encaisser
          </div>
        </motion.div>

        <motion.button
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          whileTap={CARD_TAP}
          type="button"
          onClick={() => onNavigate('cash')}
          className="text-left rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tiroir théorique</span>
            <Banknote className="w-4 h-4 text-cyan-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis?.openDrawerTheoreticalFCFA !== null && kpis?.openDrawerTheoreticalFCFA !== undefined
              ? formatFCFA(kpis.openDrawerTheoreticalFCFA)
              : 'Fermée'}
          </div>
          <div className="mt-1.5 text-xs text-cyan-600 dark:text-cyan-400 font-medium">
            Grand livre irréversible · Voir caisse
          </div>
        </motion.button>
      </motion.div>

      {/* Server-Authoritative Interactive Charts */}
      {analytics && (
        <InteractiveCharts
          analytics={analytics}
          period={period}
          onPeriodChange={onPeriodChange}
          scope={scope}
          onScopeChange={onScopeChange}
          allowCrossStation={workspace.plan.entitlements.allowCrossStationAnalytics}
          onSelectStationFromCompare={(sid) => {
            onSelectStation(sid);
            onScopeChange('station');
          }}
        />
      )}

      {/* Live Station Operations & Consumables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } }}
          className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                Opérations actives · {workspace.stations.find((s) => s.id === workspace.activeStationId)?.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Données actualisées au chargement, après chaque opération et toutes les 30 secondes.
              </p>
            </div>
            <motion.button
              whileHover={{ x: 2 }}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => onNavigate('bays')}
              className="min-h-[40px] flex items-center gap-1.5 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Gérer les baies</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </motion.button>
          </div>

          {activeWashTickets.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Aucun véhicule en cours dans cette station.
              </p>
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="button"
                onClick={onOpenNewTicket}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 erp-cta-cyan cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Enregistrer un véhicule</span>
              </motion.button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {activeWashTickets.map((ticket, idx) => {
                const bay = workspace.bays.find((b) => b.id === ticket.bayId);
                const washer = workspace.washers.find((w) => w.id === ticket.washerId);
                const isReady = ticket.status === 'PRET_A_ENCAISSER';
                return (
                  <motion.div
                    key={ticket.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{
                      opacity: 1,
                      x: 0,
                      transition: { delay: idx * 0.035, duration: 0.22, ease: EASE_OUT_EXPO },
                    }}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                          {ticket.licensePlate}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {ticket.vehicleModel} · {VEHICLE_CATEGORY_LABELS[ticket.category]}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span
                          className={`font-medium ${
                            isReady ? 'text-emerald-500' : 'text-amber-500'
                          }`}
                        >
                          {TICKET_STATUS_LABELS[ticket.status]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ticket.packageName}</span>
                        {bay && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{bay.name}</span>
                          </>
                        )}
                        {washer && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{washer.fullName}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {formatFCFA(ticket.totalFCFA)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isReady
                            ? ticket.ticketNumber
                            : `Chrono ${formatElapsed(ticket.startedAt, nowMs)}`}
                        </div>
                      </div>
                      {isReady && (
                        <motion.button
                          whileHover={BUTTON_HOVER}
                          whileTap={BUTTON_TAP}
                          type="button"
                          disabled={queuedTicketIds?.has(ticket.id)}
                          onClick={() => onOpenCheckout(ticket)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl disabled:opacity-60 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                            queuedTicketIds?.has(ticket.id)
                              ? 'bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 erp-cta-emerald'
                          }`}
                        >
                          {queuedTicketIds?.has(ticket.id)
                            ? 'En attente sync IndexedDB'
                            : 'Encaisser espèces'}
                        </motion.button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.34, ease: EASE_OUT_EXPO } }}
          className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                Stocks de la station
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Gérer
              </button>
            </div>

            <div className="space-y-3.5">
              {workspace.inventory.map((item, idx) => {
                const isLow = item.quantityMilli <= item.minThresholdMilli;
                const pct = Math.min(
                  100,
                  Math.round((item.quantityMilli / Math.max(1, item.minThresholdMilli * 3)) * 100)
                );
                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-slate-700 dark:text-slate-200 truncate">{item.name}</span>
                      <span
                        className={`font-mono tabular-nums shrink-0 font-medium ${
                          isLow ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatInventoryQty(item.quantityMilli, item.unit)} {isLow ? '· Bas' : ''}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: pct / 100 }}
                        transition={{ duration: 0.5, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
                        style={{ transformOrigin: 'left' }}
                        className={`h-full w-full rounded-full ${
                          isLow ? 'bg-rose-500' : 'bg-cyan-500'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {lowStockItems.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-rose-500 font-medium">
                {lowStockItems.length} alerte{lowStockItems.length > 1 ? 's' : ''} stock
              </span>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="font-medium text-slate-900 dark:text-white hover:text-cyan-500 cursor-pointer"
              >
                Réapprovisionner →
              </button>
            </div>
          )}
        </motion.section>
      </div>
    </div>
  );
};
