import { BayCardActions } from './BayCardActions.tsx';
import { BayActiveTicket } from './BayActiveTicket.tsx';
import React from 'react';
import { motion } from 'framer-motion';
import { type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  CARD_HOVER_LIFT,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../../../lib/motion.ts';
import {
  type BayStatus,
  type TicketStatus,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';
import { computeBaySla } from '../utils/baySla.ts';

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
                  <BayActiveTicket activeTicket={activeTicket} sla={sla} washer={washer} activeSms={activeSms}
                    nowMs={nowMs} isOnline={isOnline} smsBusyId={smsBusyId} onManualSms={onManualSms} />
                ) : (
                  <div className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                    {bay.status === 'MAINTENANCE'
                      ? 'Poste temporairement bloqué pour entretien matériel.'
                      : 'Prêt à accueillir un véhicule immédiatement.'}
                  </div>
                )}
              </div>

              <BayCardActions bay={bay} activeTicket={activeTicket} workspace={workspace} busyId={busyId} isOnline={isOnline}
                onTransition={onTransition} onOpenReceipt={onOpenReceipt} onNewTicketInBay={onNewTicketInBay}
                onToggleBayMaintenance={onToggleBayMaintenance} />
            </motion.div>
          );
        })}
      </motion.div>
    </section>
  );
};
