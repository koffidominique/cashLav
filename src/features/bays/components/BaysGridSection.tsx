import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Clock, Plus, Printer, Send, Wrench } from 'lucide-react';
import { buildWashReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../../../lib/motion.ts';
import {
  TICKET_STATUS_LABELS,
  type BayStatus,
  type TicketStatus,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';
import { computeBaySla, formatBayTimer } from '../utils/baySla.ts';

interface BaysGridSectionProps {
  workspace: WorkspaceSnapshot;
  nowMs: number;
  isOnline: boolean;
  busyId: string | null;
  smsBusyId: string | null;
  onNewTicketInBay: (bayId?: string) => void;
  onTransition: (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string }
  ) => Promise<void>;
  onToggleBayMaintenance: (bayId: string, status: BayStatus) => Promise<void>;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onManualSms: (ticketId: string) => Promise<void>;
}

export const BaysGridSection: React.FC<BaysGridSectionProps> = ({
  workspace,
  nowMs,
  isOnline,
  busyId,
  smsBusyId,
  onNewTicketInBay,
  onTransition,
  onToggleBayMaintenance,
  onOpenReceipt,
  onManualSms,
}) => {
  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);

  const overdueCount = workspace.bays.reduce((count, bay) => {
    const ticket = bay.currentTicketId ? workspace.tickets.find((t) => t.id === bay.currentTicketId) : undefined;
    if (!ticket) return count;
    const pkg = workspace.packages.find((p) => p.id === ticket.packageId);
    const sla = computeBaySla(ticket.startedAt, pkg?.durationMinutes, nowMs);
    return sla.level === 'OVERDUE' ? count + 1 : count;
  }, 0);

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Postes de lavage · {activeStation?.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {freeBays.length} baie{freeBays.length > 1 ? 's' : ''} disponible{freeBays.length > 1 ? 's' : ''} sur {workspace.bays.length}
            {overdueCount > 0 && (
              <span className="text-rose-500 font-semibold">
                {' '}· {overdueCount} baie{overdueCount > 1 ? 's' : ''} en dépassement SLA
              </span>
            )}
          </p>
        </div>
      </div>

      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {workspace.bays.map((bay) => {
          const activeTicket = bay.currentTicketId
            ? workspace.tickets.find((t) => t.id === bay.currentTicketId)
            : undefined;
          const washer = activeTicket?.washerId
            ? workspace.washers.find((w) => w.id === activeTicket.washerId)
            : undefined;
          const pkg = activeTicket
            ? workspace.packages.find((p) => p.id === activeTicket.packageId)
            : undefined;
          const sla = activeTicket ? computeBaySla(activeTicket.startedAt, pkg?.durationMinutes, nowMs) : null;
          const activeSms = activeTicket ? workspace.smsLogs.find((m) => m.ticketId === activeTicket.id) : undefined;

          const cardRing =
            sla?.level === 'OVERDUE'
              ? 'ring-1 ring-rose-500/60'
              : sla?.level === 'WARNING'
                ? 'ring-1 ring-amber-500/60'
                : bay.status === 'OCCUPEE'
                  ? 'ring-1 ring-amber-500/35'
                  : bay.status === 'MAINTENANCE'
                    ? 'ring-1 ring-rose-500/30'
                    : '';

          return (
            <motion.div
              key={bay.id}
              layout
              variants={STAGGER_ITEM}
              whileHover={CARD_HOVER_LIFT}
              className={`rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 flex flex-col justify-between min-h-[220px] ${cardRing}`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{bay.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{bay.bayType}</p>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      bay.status === 'LIBRE'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : sla?.level === 'OVERDUE'
                          ? 'text-rose-500 font-semibold'
                          : bay.status === 'OCCUPEE'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-500'
                    }`}
                  >
                    {bay.status === 'LIBRE' ? 'Libre' : bay.status === 'OCCUPEE' ? 'Occupée' : 'Maintenance'}
                  </span>
                </div>

                {activeTicket && sla ? (
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {activeTicket.licensePlate}
                      </span>
                      <span
                        className={`font-mono text-xs tabular-nums inline-flex items-center gap-1 font-semibold ${
                          sla.level === 'OVERDUE'
                            ? 'text-rose-500'
                            : sla.level === 'WARNING'
                              ? 'text-amber-500'
                              : 'text-cyan-600 dark:text-cyan-400'
                        }`}
                      >
                        {sla.level === 'OVERDUE' ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        {formatBayTimer(activeTicket.startedAt, nowMs)}
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          sla.level === 'OVERDUE'
                            ? 'bg-rose-500'
                            : sla.level === 'WARNING'
                              ? 'bg-amber-500'
                              : 'bg-cyan-500'
                        }`}
                        style={{ width: `${sla.progressPercent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        {activeTicket.vehicleModel} · {activeTicket.packageName}
                      </span>
                      <span
                        className={`font-mono tabular-nums shrink-0 font-semibold ${
                          sla.level === 'OVERDUE'
                            ? 'text-rose-500'
                            : sla.level === 'WARNING'
                              ? 'text-amber-500'
                              : 'text-slate-400'
                        }`}
                      >
                        {sla.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {TICKET_STATUS_LABELS[activeTicket.status]}
                      {washer ? ` · ${washer.fullName}` : ''}
                    </div>

                    {activeTicket.status === 'FINITION' && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={activeSms?.status === 'FAILED' ? 'text-rose-500' : activeSms?.status === 'DELIVERED' ? 'text-emerald-500' : 'text-slate-400'}>
                          {activeSms?.status === 'FAILED'
                            ? `Échec SMS (${activeSms.deliveryReceiptCode})`
                            : activeSms?.status === 'DELIVERED'
                              ? `SMS livré (${activeSms.carrierLabel})`
                              : 'SMS non envoyé'}
                        </span>
                        <button
                          type="button"
                          disabled={!isOnline || smsBusyId === activeTicket.id}
                          onClick={() => onManualSms(activeTicket.id)}
                          className="inline-flex items-center gap-1 text-cyan-500 hover:underline disabled:opacity-45 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {smsBusyId === activeTicket.id ? 'Envoi…' : 'Renvoyer'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                    {bay.status === 'MAINTENANCE'
                      ? 'Poste temporairement bloqué pour entretien matériel.'
                      : 'Prêt à accueillir un véhicule immédiatement.'}
                  </div>
                )}
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex items-center gap-2">
                {activeTicket ? (
                  <>
                    {activeTicket.status === 'EN_LAVAGE' && (
                      <motion.button
                        whileHover={BUTTON_HOVER}
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={busyId === activeTicket.id || !isOnline}
                        onClick={() => onTransition(activeTicket.id, { status: 'FINITION' })}
                        className="flex-1 min-h-[42px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 disabled:opacity-45 text-amber-600 dark:text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Passer en finition
                      </motion.button>
                    )}
                    <motion.button
                      whileHover={BUTTON_HOVER}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={busyId === activeTicket.id || !isOnline}
                      onClick={() => onTransition(activeTicket.id, { status: 'PRET_A_ENCAISSER' })}
                      className="flex-1 min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald cursor-pointer"
                    >
                      Terminer → Caisse
                    </motion.button>
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={BUTTON_TAP}
                      type="button"
                      onClick={() => onOpenReceipt(buildWashReceiptData(activeTicket, workspace))}
                      title="Imprimer / Exporter ticket de lavage"
                      aria-label="Imprimer ticket de lavage"
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-cyan-500 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                    </motion.button>
                  </>
                ) : bay.status === 'LIBRE' ? (
                  <>
                    <motion.button
                      whileHover={BUTTON_HOVER}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={!isOnline}
                      onClick={() => onNewTicketInBay(bay.id)}
                      className="flex-1 min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Affecter véhicule</span>
                    </motion.button>
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={!isOnline}
                      onClick={() => onToggleBayMaintenance(bay.id, 'MAINTENANCE')}
                      title="Mettre en maintenance"
                      aria-label="Mettre en maintenance"
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Wrench className="w-4 h-4" />
                    </motion.button>
                  </>
                ) : (
                  <motion.button
                    whileHover={{ scale: 1.015 }}
                    whileTap={BUTTON_TAP}
                    type="button"
                    disabled={!isOnline}
                    onClick={() => onToggleBayMaintenance(bay.id, 'LIBRE')}
                    className="w-full min-h-[42px] rounded-xl erp-surface-sub text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Remettre en service
                  </motion.button>
                )}
              </div>
            </motion.div>
          );
        })}
      </motion.div>
    </section>
  );
};
