import React from 'react';
import { motion } from 'framer-motion';
import { Database, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import type { OfflineCashQueueItem } from '../../../lib/offlineCashQueue.ts';
import { BUTTON_TAP, EASE_OUT_EXPO } from '../../../lib/motion.ts';
import { formatFCFA } from '../../../types/erp.ts';

interface OfflineQueueDrawerProps {
  items: OfflineCashQueueItem[];
  isOnline: boolean;
  pendingCount: number;
  syncedCount: number;
  syncing: boolean;
  onSyncNow: () => Promise<unknown>;
  onRetryItem: (idempotencyKey: string) => Promise<void>;
  onRemoveItem: (idempotencyKey: string) => Promise<void>;
  onClearSynced: () => Promise<void>;
  onClose: () => void;
}

export const OfflineQueueDrawer: React.FC<OfflineQueueDrawerProps> = ({
  items,
  isOnline,
  pendingCount,
  syncedCount,
  syncing,
  onSyncNow,
  onRetryItem,
  onRemoveItem,
  onClearSynced,
  onClose,
}) => {
  const pendingTotalFCFA = items
    .filter((i) => i.status === 'PENDING' || i.status === 'SYNCING' || i.status === 'CONFLICT')
    .reduce((sum, i) => sum + i.totalFCFA, 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
      exit={{ opacity: 0, y: 12, scale: 0.97, transition: { duration: 0.16 } }}
      className="pointer-events-auto w-full sm:w-[460px] max-h-[54vh] flex flex-col rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-cyan-500" />
            <span>File locale IndexedDB ({items.length})</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Relecture FIFO idempotente · Total en attente {formatFCFA(pendingTotalFCFA)}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOnline && pendingCount > 0 && (
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              disabled={syncing}
              onClick={() => onSyncNow()}
              className="min-h-[30px] px-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              <span>Synchroniser</span>
            </motion.button>
          )}
          {syncedCount > 0 && (
            <button
              type="button"
              onClick={() => onClearSynced()}
              className="min-h-[30px] px-2 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Vider traités
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Réduire la file locale"
            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06] px-4">
        {items.map((item) => (
          <div key={item.idempotencyKey} className="py-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {item.ticketNumber} · {item.licensePlate}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {item.clientName} · {item.vehicleModel}
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-white">
                  {formatFCFA(item.totalFCFA)}
                </div>
                <div
                  className={`text-[11px] font-medium ${
                    item.status === 'SYNCED'
                      ? 'text-emerald-500'
                      : item.status === 'CONFLICT'
                        ? 'text-rose-500'
                        : item.status === 'SYNCING'
                          ? 'text-cyan-500'
                          : 'text-amber-500'
                  }`}
                >
                  {item.status === 'SYNCED'
                    ? 'Synchronisé'
                    : item.status === 'CONFLICT'
                      ? 'Conflit serveur'
                      : item.status === 'SYNCING'
                        ? 'Envoi...'
                        : 'En attente sync'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              <span>
                Reçu {formatFCFA(item.cashReceivedFCFA)} · Rendu {formatFCFA(item.changeReturnedFCFA)}
                {typeof item.retryCount === 'number' && item.retryCount > 0 ? ` · ${item.retryCount} essai${item.retryCount > 1 ? 's' : ''}` : ''}
              </span>
              <span>
                {new Date(item.lastAttemptAt ?? item.createdAt).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>

            {item.errorMessage && (
              <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 text-[11px] text-rose-500">
                {item.errorMessage}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-0.5">
              {(item.status === 'CONFLICT' || (item.status === 'PENDING' && Boolean(item.errorMessage))) && (
                <button
                  type="button"
                  onClick={() => onRetryItem(item.idempotencyKey)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Réessayer</span>
                </button>
              )}
              {item.status !== 'SYNCING' && (
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.idempotencyKey)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{item.status === 'SYNCED' ? 'Retirer' : 'Supprimer'}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
};
