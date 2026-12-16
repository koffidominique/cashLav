import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, CheckCircle2, MessageSquare, Play, Plus, Printer, Send, Wrench } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { buildWashReceiptData, type ReceiptDocumentData } from '../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  TICKET_STATUS_LABELS,
  VEHICLE_CATEGORY_LABELS,
  type BayStatus,
  type TicketStatus,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface BaysQueueViewProps {
  workspace: WorkspaceSnapshot;
  queuedTicketIds?: Set<string>;
  onNewTicketInBay: (bayId?: string) => void;
  onTransitionStatus: (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string }
  ) => Promise<void>;
  onToggleBayMaintenance: (bayId: string, status: BayStatus) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onSendSms: (ticketId: string) => Promise<void>;
}

function formatTimer(iso?: string, nowMs = Date.now()): string {
  if (!iso) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export const BaysQueueView: React.FC<BaysQueueViewProps> = ({
  workspace,
  queuedTicketIds,
  onNewTicketInBay,
  onTransitionStatus,
  onToggleBayMaintenance,
  onOpenCheckout,
  onOpenReceipt,
  onSendSms,
}) => {
  const isOnline = useOnlineStatus();
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [smsBusyId, setSmsBusyId] = useState<string | null>(null);
  const [assignBayMap, setAssignBayMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const waitingTickets = workspace.tickets.filter((t) => t.status === 'EN_ATTENTE');
  const readyTickets = workspace.tickets.filter((t) => t.status === 'PRET_A_ENCAISSER');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);

  const handleManualSms = async (ticketId: string) => {
    if (!isOnline) return;
    setSmsBusyId(ticketId);
    try {
      await onSendSms(ticketId);
    } catch {
      // The parent displays the API error.
    } finally {
      setSmsBusyId(null);
    }
  };

  const handleTransition = async (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string }
  ) => {
    if (!isOnline) return;
    setBusyId(ticketId);
    try {
      await onTransitionStatus(ticketId, payload);
    } catch {
      // The parent displays the API error.
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wash Bays Grid */}
      <section>
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Postes de lavage · {activeStation?.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {freeBays.length} baie{freeBays.length > 1 ? 's' : ''} disponible{freeBays.length > 1 ? 's' : ''} sur {workspace.bays.length}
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
            const activeSms = activeTicket ? workspace.smsLogs.find((m) => m.ticketId === activeTicket.id) : undefined;

            return (
              <motion.div
                key={bay.id}
                layout
                variants={STAGGER_ITEM}
                whileHover={CARD_HOVER_LIFT}
                className={`rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 flex flex-col justify-between min-h-[220px] ${
                  bay.status === 'OCCUPEE'
                    ? 'ring-1 ring-amber-500/35'
                    : bay.status === 'MAINTENANCE'
                      ? 'ring-1 ring-rose-500/30'
                      : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {bay.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{bay.bayType}</p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        bay.status === 'LIBRE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : bay.status === 'OCCUPEE'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-500'
                      }`}
                    >
                      {bay.status === 'LIBRE'
                        ? 'Libre'
                        : bay.status === 'OCCUPEE'
                          ? 'Occupée'
                          : 'Maintenance'}
                    </span>
                  </div>

                  {activeTicket ? (
                    <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {activeTicket.licensePlate}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-cyan-600 dark:text-cyan-400">
                          {formatTimer(activeTicket.startedAt, nowMs)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        {activeTicket.vehicleModel} · {activeTicket.packageName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {TICKET_STATUS_LABELS[activeTicket.status]}
                        {washer ? ` · ${washer.fullName}` : ''}
                      </div>
                      {activeTicket.status === 'FINITION' && <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={activeSms?.status === 'FAILED' ? 'text-rose-500' : activeSms?.status === 'DELIVERED' ? 'text-emerald-500' : 'text-slate-400'}>{activeSms?.status === 'FAILED' ? `Échec SMS (${activeSms.deliveryReceiptCode})` : activeSms?.status === 'DELIVERED' ? `SMS simulé livré (${activeSms.carrierLabel})` : 'SMS non envoyé'}</span>
                        <button type="button" disabled={!isOnline || smsBusyId === activeTicket.id} onClick={() => handleManualSms(activeTicket.id)} className="inline-flex items-center gap-1 text-cyan-500 hover:underline disabled:opacity-45"><Send className="w-3 h-3" />{smsBusyId === activeTicket.id ? 'Envoi…' : 'Renvoyer'}</button>
                      </div>}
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
                          onClick={() =>
                            handleTransition(activeTicket.id, { status: 'FINITION' })
                          }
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
                        onClick={() =>
                          handleTransition(activeTicket.id, { status: 'PRET_A_ENCAISSER' })
                        }
                        className="flex-1 min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald cursor-pointer"
                      >
                        Terminer → Caisse
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={BUTTON_TAP}
                        type="button"
                        onClick={() =>
                          onOpenReceipt(buildWashReceiptData(activeTicket, workspace))
                        }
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

      {/* Queue + Ready to Checkout */}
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
                        onChange={(e) =>
                          setAssignBayMap((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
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
                          handleTransition(t.id, {
                            status: 'EN_LAVAGE',
                            bayId: chosenBay,
                            washerId:
                              t.washerId ||
                              workspace.washers.find((w) => w.status === 'DISPONIBLE')?.id,
                          })
                        }
                        className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Démarrer</span>
                      </motion.button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Prêts pour encaissement espèces ({readyTickets.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Lavages terminés en attente de règlement au comptoir
            </p>
          </div>

          {readyTickets.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <span>Tous les véhicules terminés ont été encaissés.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {readyTickets.map((t) => {
                const latestSms = workspace.smsLogs.find((m) => m.ticketId === t.id);
                return (
                  <div
                    key={t.id}
                    className="py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                          {t.licensePlate}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {t.vehicleModel}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {t.ticketNumber} · {t.packageName} · {t.clientName}
                      </div>
                      <div className="mt-0.5 text-[11px] flex items-center gap-1.5">
                        <MessageSquare
                          className={`w-3 h-3 shrink-0 ${
                            latestSms?.status === 'DELIVERED'
                              ? 'text-emerald-500'
                              : latestSms?.status === 'FAILED'
                                ? 'text-rose-500'
                                : 'text-slate-400'
                          }`}
                        />
                        {latestSms ? (
                          <span
                            className={
                              latestSms.status === 'DELIVERED'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-500'
                            }
                          >
                            {latestSms.status === 'DELIVERED'
                              ? `SMS livré (${latestSms.carrierLabel})`
                              : `Échec SMS (${latestSms.deliveryReceiptCode})`}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            SMS non envoyé ({t.clientPhone})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white mr-1">
                        {formatFCFA(t.totalFCFA)}
                      </span>
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={!isOnline || smsBusyId === t.id}
                        onClick={() => handleManualSms(t.id)}
                        title={
                          latestSms
                            ? 'Renvoyer le SMS « Véhicule prêt »'
                            : 'Envoyer un SMS « Véhicule prêt »'
                        }
                        aria-label="Envoyer SMS client"
                        className="min-h-[44px] px-2.5 flex items-center justify-center gap-1 rounded-xl erp-surface-sub text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 disabled:opacity-45 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{smsBusyId === t.id ? '...' : 'SMS'}</span>
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={BUTTON_TAP}
                        type="button"
                        onClick={() => onOpenReceipt(buildWashReceiptData(t, workspace))}
                        title="Imprimer / Exporter ticket client"
                        aria-label="Imprimer ticket client"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-cyan-500 cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                      </motion.button>
                      <motion.button
                        whileHover={BUTTON_HOVER}
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={queuedTicketIds?.has(t.id)}
                        onClick={() => onOpenCheckout(t)}
                        className={`min-h-[44px] px-4 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          queuedTicketIds?.has(t.id)
                            ? 'bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300'
                            : !isOnline
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 erp-cta-emerald'
                        }`}
                      >
                        <Banknote className="w-4 h-4" />
                        <span>
                          {queuedTicketIds?.has(t.id)
                            ? 'En file sync'
                            : !isOnline
                              ? 'Encaisser (File)'
                              : 'Encaisser'}
                        </span>
                      </motion.button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
