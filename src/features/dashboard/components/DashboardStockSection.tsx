import React from 'react';
import { motion } from 'framer-motion';
import { EASE_OUT_EXPO } from '../../../lib/motion.ts';
import { formatInventoryQty, type WorkspaceSnapshot } from '../../../types/erp.ts';

export function DashboardStockSection({ workspace, onNavigate }: {
  workspace: WorkspaceSnapshot;
  onNavigate: (tab: 'bays' | 'cash' | 'inventory') => void;
}) {
  const lowStockItems = workspace.inventory.filter((i) => i.quantityMilli <= i.minThresholdMilli);
  return (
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
  );
}
