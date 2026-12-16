import React from 'react';
import { motion } from 'framer-motion';
import { Banknote, Car, Plus, ShieldCheck, TrendingUp, AlertTriangle, Clock } from 'lucide-react';
import { STAGGER_CONTAINER, STAGGER_ITEM, BUTTON_TAP } from '../lib/motion.ts';
import { formatFCFA, type AnalyticsOverview, type WorkspaceSnapshot } from '../types/erp.ts';

interface MobileDashboardViewProps {
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  queuedTicketIds?: Set<string>;
  onOpenNewTicket: () => void;
  onOpenCheckout: (ticketId: string) => void;
  onNavigateCash: () => void;
  onNavigateBays: () => void;
}

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
  active,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  active?: boolean;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 10, scale: 0.98 },
        visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.2 } },
      }}
      initial="hidden"
      animate="visible"
      className={`rounded-xl border p-3 sm:p-3.5 ${
        active
          ? 'bg-white dark:bg-[#131A26] border-cyan-500/40 shadow-[0_10px_24px_-8px_rgba(6,182,212,0.25)]'
          : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200/60 dark:border-white/[0.06]'
      }`}
    >
      <div className="flex items-center justify-between mb-2">
        <span className={`text-[10px] font-medium truncate ${color}`}>{label}</span>
        <Icon className="w-4 h-4 shrink-0" />
      </div>
      <div className={`text-sm sm:text-base font-bold font-mono tabular-nums ${color}`}>
        {value}
      </div>
      <span className="text-[10px] text-slate-500 dark:text-slate-400">{sub}</span>
    </motion.div>
  );
}

export function MobileDashboardView({
  workspace,
  analytics,
  queuedTicketIds,
  onOpenNewTicket,
  onOpenCheckout,
  onNavigateCash,
  onNavigateBays,
}: MobileDashboardViewProps) {
  const kpis = analytics?.kpis;
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const activeWashTickets = workspace.tickets.filter(
    (t) => t.status === 'EN_LAVAGE' || t.status === 'FINITION' || t.status === 'PRET_A_ENCAISSER'
  );
  const readyToPay = activeWashTickets.filter((t) => t.status === 'PRET_A_ENCAISSER');
  const openSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const lowStockCount = workspace.inventory.filter(
    (i) => i.quantityMilli <= i.minThresholdMilli
  ).length;

  return (
    <div className="space-y-3 pt-1 pb-24">
      {/* Station header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-4 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            {activeStation?.name ?? 'Station'}
          </h2>
          <span className={`text-[10px] font-medium px-2 py-1 rounded-full ${
            openSession ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-500' : 'bg-rose-500/15 border border-rose-500/40 text-rose-500'
          }`}>
            {openSession ? 'Caisse ouverte' : 'Caisse fermée'}
          </span>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {activeStation?.commune} · {activeStation?.phone ?? ''} · Plan {workspace.plan.name}
        </p>
      </motion.div>

      {/* KPI strip - 2 columns on mobile */}
      <motion.div variants={STAGGER_CONTAINER} initial="hidden" animate="visible">
        <motion.div
          variants={STAGGER_ITEM}
          className="px-4 grid grid-cols-2 gap-2"
        >
          <KpiCard
            label="CA du jour"
            value={kpis ? formatFCFA(kpis.generatedRevenueFCFA) : '—'}
            sub={`${kpis?.paidTicketsCount ?? 0} tickets`}
            icon={Banknote}
            color="text-cyan-600 dark:text-cyan-400"
          />
          <KpiCard
            label="Encaissements"
            value={kpis ? formatFCFA(kpis.cashCollectedFCFA) : '—'}
            sub={`Remb. -${formatFCFA(kpis?.refundedFCFA ?? 0)}`}
            icon={TrendingUp}
            color="text-emerald-600 dark:text-emerald-400"
          />
          <KpiCard
            label="En cours"
            value={`${activeWashTickets.length}`}
            sub={`${readyToPay.length} à encaisser`}
            icon={Car}
            color="text-amber-600 dark:text-amber-400"
            active={activeWashTickets.length > 0}
          />
          <KpiCard
            label="Résultat net"
            value={kpis ? formatFCFA(kpis.netCashResultFCFA) : '—'}
            sub={`Dép. -${formatFCFA(kpis?.expensesFCFA ?? 0)}`}
            icon={ShieldCheck}
            color="text-slate-600 dark:text-slate-400"
          />
        </motion.div>

        {/* Quick actions row */}
        <motion.div
          variants={STAGGER_ITEM}
          className="px-4 grid grid-cols-2 gap-2 mt-3"
        >
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onOpenNewTicket}
            className="min-h-[48px] rounded-xl border-2 border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex flex-col items-center justify-center gap-1 text-[10px] font-medium cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>Nouveau lavage</span>
          </motion.button>
          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onNavigateCash}
            className="min-h-[48px] rounded-xl border-2 border-slate-200/60 dark:border-white/[0.08] bg-white dark:bg-[#131A26] text-slate-900 dark:text-white flex flex-col items-center justify-center gap-1 text-[10px] font-medium cursor-pointer"
          >
            <Banknote className="w-5 h-5" />
            <span>Caisse</span>
          </motion.button>
        </motion.div>

        {/* Active tickets list */}
        {activeWashTickets.length > 0 && (
          <motion.div
            variants={STAGGER_ITEM}
            className="px-4 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26]"
          >
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 dark:border-white/[0.06]">
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Lavages actifs
              </span>
              <button
                type="button"
                onClick={onNavigateBays}
                className="text-[10px] font-medium text-cyan-600 dark:text-cyan-400"
              >
                Voir les baies
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {activeWashTickets.map((ticket) => {
                const isReady = ticket.status === 'PRET_A_ENCAISSER';
                const washer = workspace.washers.find((w) => w.id === ticket.washerId);
                return (
                  <motion.div
                    key={ticket.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="px-3 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {ticket.licensePlate}
                        </span>
                        {isReady && (
                          <span className="text-[9px] bg-emerald-500/15 text-emerald-500 px-1.5 py-0.5 rounded">
                            Prêt
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <span>{ticket.packageName}</span>
                        {washer && <span>· {washer.fullName}</span>}
                      </div>
                    </div>
                    <div className="text-right min-w-[72px]">
                      <div className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatFCFA(ticket.totalFCFA)}
                      </div>
                      {isReady && (
                        <motion.button
                          whileTap={BUTTON_TAP}
                          type="button"
                          disabled={queuedTicketIds?.has(ticket.id)}
                          onClick={() => onOpenCheckout(ticket.id)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                            queuedTicketIds?.has(ticket.id)
                              ? 'bg-amber-500/20 border border-amber-500/40 text-amber-600'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          }`}
                        >
                          Encaisser
                        </motion.button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Stock alert */}
        {lowStockCount > 0 && (
          <motion.div
            variants={STAGGER_ITEM}
            className="px-4 mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3"
          >
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
                {lowStockCount} article{lowStockCount > 1 ? 's' : ''} en stock critique
              </span>
            </div>
            <button
              type="button"
              className="w-full min-h-[36px] rounded-lg border border-rose-500/40 bg-transparent text-[10px] font-medium text-rose-600 dark:text-rose-400 cursor-pointer"
            >
              Consulter les stocks
            </button>
          </motion.div>
        )}
      </motion.div>
    </div>
  );
}
