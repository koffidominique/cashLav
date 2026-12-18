import React from 'react';
import { motion } from 'framer-motion';
import { Banknote } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { formatFCFA, type WashTicket } from '../../../types/erp.ts';

export function ReadyCashTickets({ readyTickets, queuedTicketIds, isOnline, onOpenCheckout }: {
  readyTickets: WashTicket[]; queuedTicketIds?: Set<string>; isOnline: boolean;
  onOpenCheckout: (ticket: WashTicket) => void;
}) {
  return (
    <div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
        Tickets à encaisser ({readyTickets.length})
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
        Encaissement espèces avec calcul automatique de la monnaie CFA et clé d’idempotence
      </p>

      {readyTickets.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun ticket en attente d’encaissement sur cette station.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {readyTickets.map((t) => (
            <div key={t.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {t.licensePlate} · {t.ticketNumber}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.vehicleModel} · {t.packageName}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatFCFA(t.totalFCFA)}
                </span>
                <motion.button
                  whileHover={BUTTON_HOVER}
                  whileTap={BUTTON_TAP}
                  type="button"
                  disabled={queuedTicketIds?.has(t.id)}
                  onClick={() => onOpenCheckout(t)}
                  className={`min-h-[42px] px-3.5 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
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
          ))}
        </div>
      )}
    </div>
  );
}
