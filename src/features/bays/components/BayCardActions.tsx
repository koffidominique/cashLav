import React from 'react';
import { motion } from 'framer-motion';
import { Plus, Printer, Wrench, XCircle } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { buildWashReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import type { BayStatus, TicketStatus, WashBay, WashTicket, WorkspaceSnapshot } from '../../../types/erp.ts';

export function BayCardActions({ bay, activeTicket, workspace, busyId, isOnline, onTransition, onOpenReceipt, onNewTicketInBay, onToggleBayMaintenance }: {
  bay: WashBay; activeTicket: WashTicket | undefined; workspace: WorkspaceSnapshot; busyId: string | null; isOnline: boolean;
  onTransition: (ticketId: string, payload: { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string }) => Promise<void>;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void; onNewTicketInBay: (bayId?: string) => void;
  onToggleBayMaintenance: (bayId: string, status: BayStatus) => Promise<void>;
}) {
  return (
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
                      disabled={busyId === activeTicket.id || !isOnline}
                      onClick={() => onTransition(activeTicket.id, { status: 'ANNULE', cancelReason: 'Annulé depuis la baie' })}
                      title="Annuler ce ticket"
                      aria-label="Annuler le ticket"
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-rose-500 disabled:opacity-45 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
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
  );
}
