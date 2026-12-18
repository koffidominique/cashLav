import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, Plus } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP, EASE_OUT_EXPO } from '../../../lib/motion.ts';
import {
  formatFCFA,
  formatInventoryQty,
  TICKET_STATUS_LABELS,
  VEHICLE_CATEGORY_LABELS,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';
import { computeBaySla, formatBayTimer } from '../../bays/utils/baySla.ts';

interface DashboardOperationsSectionProps {
  workspace: WorkspaceSnapshot;
  nowMs: number;
  queuedTicketIds?: Set<string>;
  onOpenNewTicket: () => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onNavigate: (tab: 'bays' | 'cash' | 'inventory') => void;
}

export const DashboardOperationsSection: React.FC<DashboardOperationsSectionProps> = ({
  workspace,
  nowMs,
  queuedTicketIds,
  onOpenNewTicket,
  onOpenCheckout,
  onNavigate,
}) => {
  const activeWashTickets = workspace.tickets.filter(
    (t) => t.status === 'EN_LAVAGE' || t.status === 'FINITION' || t.status === 'PRET_A_ENCAISSER'
  );
  const lowStockItems = workspace.inventory.filter(
    (i) => i.quantityMilli <= i.minThresholdMilli
  );
  const activeStationName =
    workspace.stations.find((s) => s.id === workspace.activeStationId)?.name ?? '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } }}
        className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Opérations actives · {activeStationName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Suivi temps réel des baies, alertes délai et véhicules prêts à encaisser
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
              const pkg = workspace.packages.find((p) => p.id === ticket.packageId);
              const isReady = ticket.status === 'PRET_A_ENCAISSER';
              const sla = !isReady ? computeBaySla(ticket.startedAt, pkg?.durationMinutes, nowMs) : null;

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
                      {sla && sla.level !== 'OK' && (
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            sla.level === 'OVERDUE' ? 'text-rose-500' : 'text-amber-500'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{sla.label}</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className={`font-medium ${isReady ? 'text-emerald-500' : 'text-amber-500'}`}>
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
                      <div
                        className={`text-[11px] ${
                          sla?.level === 'OVERDUE'
                            ? 'text-rose-500 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isReady ? ticket.ticketNumber : `Chrono ${formatBayTimer(ticket.startedAt, nowMs)}`}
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
                        {queuedTicketIds?.has(ticket.id) ? 'En attente sync IndexedDB' : 'Encaisser espèces'}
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
              const pct = Math.min(100, Math.round((item.quantityMilli / Math.max(1, item.minThresholdMilli * 3)) * 100));
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-slate-700 dark:text-slate-200 truncate">{item.name}</span>
                    <span className={`font-mono tabular-nums shrink-0 font-medium ${isLow ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'}`}>
                      {formatInventoryQty(item.quantityMilli, item.unit)} {isLow ? '· Bas' : ''}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: pct / 100 }}
                      transition={{ duration: 0.5, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
                      style={{ transformOrigin: 'left' }}
                      className={`h-full w-full rounded-full ${isLow ? 'bg-rose-500' : 'bg-cyan-500'}`}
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
  );
};
