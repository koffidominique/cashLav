import React from 'react';
import { formatFCFA, VEHICLE_CATEGORY_LABELS, type WashTicket } from '../../../types/erp.ts';

export function CheckoutTicketSummary({ ticket }: { ticket: WashTicket }) {
  return (
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{ticket.vehicleModel} · {VEHICLE_CATEGORY_LABELS[ticket.category]}</span>
                  <span>{ticket.clientName}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-700 dark:text-slate-200">{ticket.packageName}</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(ticket.basePriceFCFA)}</span>
                </div>
                {ticket.optionsPriceFCFA > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Options ({ticket.extraOptions.join(', ')})</span>
                    <span className="font-mono tabular-nums">+{formatFCFA(ticket.optionsPriceFCFA)}</span>
                  </div>
                )}
                {ticket.discountFCFA > 0 && (
                  <div className="flex items-center justify-between text-xs text-emerald-500">
                    <span>Fidélité (10e lavage offert)</span>
                    <span className="font-mono tabular-nums">-{formatFCFA(ticket.discountFCFA)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">Net à payer en espèces</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">{formatFCFA(ticket.totalFCFA)}</span>
                </div>
              </div>
  );
}
