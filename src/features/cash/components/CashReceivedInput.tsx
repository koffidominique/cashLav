import React from 'react';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import { formatFCFA, type WashTicket } from '../../../types/erp.ts';
import { CFA_BILLS, CFA_QUICK_DELTAS } from '../utils/cashCalculations.ts';

export function CashReceivedInput({ ticket, cashInput, setCashInput }: {
  ticket: WashTicket; cashInput: number; setCashInput: React.Dispatch<React.SetStateAction<number>>;
}) {
  return (
              <div>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Espèces reçues du client (FCFA)</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setCashInput(0)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                      <RotateCcw className="w-3 h-3" /><span>Effacer</span>
                    </button>
                    <button type="button" onClick={() => setCashInput(ticket.totalFCFA)} className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer">
                      Compte exact
                    </button>
                  </div>
                </div>

                <input
                  type="number" min={0} step={500} value={cashInput}
                  onChange={(e) => setCashInput(Math.max(0, Math.round(Number(e.target.value))))}
                  className="w-full min-h-[48px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-4 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CFA_QUICK_DELTAS.map((delta) => (
                    <button
                      key={delta} type="button"
                      onClick={() => setCashInput((prev) => prev + delta)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
                    >
                      +{delta.toLocaleString('fr-FR')}
                    </button>
                  ))}
                </div>

                <div className="mt-2 grid grid-cols-3 gap-2">
                  {CFA_BILLS.map((bill) => (
                    <motion.button
                      key={bill} type="button" whileHover={{ scale: 1.03, y: -1 }} whileTap={{ scale: 0.96 }}
                      onClick={() => setCashInput(bill)}
                      className={`min-h-[40px] rounded-xl text-xs font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                        cashInput === bill
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500 shadow-[0_6px_16px_-4px_rgba(16,185,129,0.4)]'
                          : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {formatFCFA(bill)}
                    </motion.button>
                  ))}
                </div>
              </div>
  );
}
