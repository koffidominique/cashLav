import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import { SPRING_SNAPPY } from '../../lib/motion.ts';
import { formatInventoryQty } from '../../types/erp.ts';
import type { useStockAlerts } from '../../hooks/useStockAlerts.ts';

type StockAlerts = Pick<ReturnType<typeof useStockAlerts>, 'activeToasts' | 'dismissToast' | 'acknowledgeAlert'>;

export function StockAlertToasts({ stockAlerts, onOpenInventory }: { stockAlerts: StockAlerts; onOpenInventory: () => void }) {
  return (
        <div
          aria-live="assertive"
          className="fixed top-20 right-4 md:right-22 z-50 w-[calc(100%-2rem)] max-w-sm space-y-2 pointer-events-none"
        >
          <AnimatePresence>
            {stockAlerts.activeToasts.map((toast) => (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, x: 24, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.96 }}
                transition={SPRING_SNAPPY}
                role="alert"
                className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-[#131A26]/95 backdrop-blur-md border border-rose-500/45 shadow-[0_18px_40px_-10px_rgba(244,63,94,0.4)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                        {toast.severity === 'URGENT'
                          ? 'Alerte stock critique urgente'
                          : 'Seuil critique atteint'}{' '}
                        · {toast.stationName}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                        {toast.itemName}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                        Reste {formatInventoryQty(toast.quantityMilli, toast.unit)} (seuil{' '}
                        {formatInventoryQty(toast.minThresholdMilli, toast.unit)})
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fermer la notification"
                    onClick={() => stockAlerts.dismissToast(toast.id)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => stockAlerts.acknowledgeAlert(toast.id)}
                    className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Acquitter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenInventory();
                      stockAlerts.dismissToast(toast.id);
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Ouvrir Stocks
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

  );
}
