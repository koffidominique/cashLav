import { ReadyBayTickets } from './ReadyBayTickets.tsx';
import React from 'react';
import { motion } from 'framer-motion';
import { Play } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  formatFCFA,
  VEHICLE_CATEGORY_LABELS,
  type TicketStatus,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';

interface QueueAndReadySectionProps {
  workspace: WorkspaceSnapshot;
  queuedTicketIds?: Set<string>;
  isOnline: boolean;
  busyId: string | null;
  smsBusyId: string | null;
  assignBayMap: Record<string, string>;
  onAssignBayChange: (ticketId: string, bayId: string) => void;
  onNewTicketInBay: (bayId?: string) => void;
  onTransition: (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string }
  ) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onManualSms: (ticketId: string) => Promise<void>;
}

export const QueueAndReadySection: React.FC<QueueAndReadySectionProps> = ({
  workspace,
  queuedTicketIds,
  isOnline,
  busyId,
  smsBusyId,
  assignBayMap,
  onAssignBayChange,
  onNewTicketInBay,
  onTransition,
  onOpenCheckout,
  onOpenReceipt,
  onManualSms,
}) => {
  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const waitingTickets = workspace.tickets.filter((t) => t.status === 'EN_ATTENTE');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              File d’attente ({waitingTickets.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Véhicules enregistrés prêts à entrer en baie
            </p>
          </div>
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            disabled={!isOnline}
            onClick={() => onNewTicketInBay(undefined)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl erp-surface-sub bg-slate-100 dark:bg-white/[0.06] text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap cursor-pointer"
          >
            + Ajouter en file
          </motion.button>
        </div>

        {waitingTickets.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucun véhicule en attente pour le moment.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {waitingTickets.map((t) => {
              const chosenBay = assignBayMap[t.id] || freeBays[0]?.id || '';
              return (
                <div key={t.id} className="py-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {t.licensePlate}
                      </span>
                      <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                        {t.vehicleModel} · {VEHICLE_CATEGORY_LABELS[t.category]}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-cyan-600 dark:text-cyan-400">
                      {formatFCFA(t.totalFCFA)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={chosenBay}
                      onChange={(e) => onAssignBayChange(t.id, e.target.value)}
                      className="flex-1 min-w-[140px] min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                    >
                      {freeBays.length === 0 ? (
                        <option value="">Aucune baie libre</option>
                      ) : (
                        freeBays.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.bayType})
                          </option>
                        ))
                      )}
                    </select>
                    <motion.button
                      whileHover={BUTTON_HOVER}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={!chosenBay || busyId === t.id || !isOnline}
                      onClick={() =>
                        onTransition(t.id, {
                          status: 'EN_LAVAGE',
                          bayId: chosenBay,
                          washerId:
                            t.washerId || workspace.washers.find((w) => w.status === 'DISPONIBLE')?.id,
                        })
                      }
                      className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Démarrer</span>
                    </motion.button>
                    <motion.button
                      whileHover={BUTTON_HOVER}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={busyId === t.id || !isOnline}
                      onClick={() => onTransition(t.id, { status: 'ANNULE', cancelReason: 'Annulé depuis la file' })}
                      title="Annuler ce ticket"
                      aria-label="Annuler le ticket en attente"
                      className="min-h-[40px] px-3 rounded-xl erp-surface-sub text-xs font-medium text-slate-500 hover:text-rose-500 disabled:opacity-45 cursor-pointer"
                    >
                      Annuler
                    </motion.button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ReadyBayTickets workspace={workspace} queuedTicketIds={queuedTicketIds} isOnline={isOnline}
        busyId={busyId} smsBusyId={smsBusyId} onOpenCheckout={onOpenCheckout} onOpenReceipt={onOpenReceipt}
        onManualSms={onManualSms} onTransition={onTransition} />
    </div>
  );
};
