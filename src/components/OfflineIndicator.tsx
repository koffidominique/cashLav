import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  RefreshCw,
  RotateCcw,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { OfflineCashQueueItem } from '../lib/offlineCashQueue.ts';
import { BUTTON_TAP, EASE_OUT_EXPO, SPRING_MODAL } from '../lib/motion.ts';
import { formatFCFA } from '../types/erp.ts';

interface OfflineIndicatorProps {
  items: OfflineCashQueueItem[];
  pendingCount: number;
  conflictCount: number;
  syncedCount: number;
  syncing: boolean;
  onSyncNow: () => Promise<unknown>;
  onRetryItem: (idempotencyKey: string) => Promise<void>;
  onRemoveItem: (idempotencyKey: string) => Promise<void>;
  onClearSynced: () => Promise<void>;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  items,
  pendingCount,
  conflictCount,
  syncedCount,
  syncing,
  onSyncNow,
  onRetryItem,
  onRemoveItem,
  onClearSynced,
}) => {
  const isOnline = useOnlineStatus();
  const [expanded, setExpanded] = useState(false);

  const visible = !isOnline || items.length > 0 || syncing;

  const toneClass = !isOnline
    ? 'bg-amber-500 border-amber-300/60 text-slate-950 shadow-[0_18px_36px_-8px_rgba(245,158,11,0.6)]'
    : conflictCount > 0
      ? 'bg-rose-600 border-rose-400/60 text-white shadow-[0_18px_36px_-8px_rgba(244,63,94,0.55)]'
      : syncing || pendingCount > 0
        ? 'bg-cyan-500 border-cyan-300/60 text-slate-950 shadow-[0_18px_36px_-8px_rgba(6,182,212,0.55)]'
        : 'bg-emerald-500 border-emerald-300/60 text-slate-950 shadow-[0_18px_36px_-8px_rgba(16,185,129,0.5)]';

  const statusText = !isOnline
    ? pendingCount > 0
      ? `Hors-ligne · ${pendingCount} encaissement${pendingCount > 1 ? 's' : ''} en file IndexedDB`
      : 'Hors-ligne · Cache PWA actif (encaissement en file locale possible)'
    : syncing
      ? `Synchronisation IndexedDB en cours (${pendingCount})...`
      : conflictCount > 0
        ? `${conflictCount} conflit${conflictCount > 1 ? 's' : ''} de synchro IndexedDB`
        : pendingCount > 0
          ? `${pendingCount} encaissement${pendingCount > 1 ? 's' : ''} en attente de synchro`
          : `${syncedCount} encaissement${syncedCount > 1 ? 's' : ''} synchronisé${syncedCount > 1 ? 's' : ''}`;

  return (
    <AnimatePresence>
      {visible && (
        <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-50 flex flex-col items-start gap-2 pointer-events-none">
          <AnimatePresence>
            {expanded && items.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  transition: { duration: 0.22, ease: EASE_OUT_EXPO },
                }}
                exit={{ opacity: 0, y: 12, scale: 0.97, transition: { duration: 0.16 } }}
                className="pointer-events-auto w-full sm:w-[460px] max-h-[52vh] flex flex-col rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-cyan-500" />
                      <span>File locale IndexedDB ({items.length})</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Relecture FIFO idempotente au retour réseau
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
                      onClick={() => setExpanded(false)}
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
                        </span>
                        <span>
                          {new Date(item.createdAt).toLocaleTimeString('fr-FR', {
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
                        {item.status === 'CONFLICT' && (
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
            )}
          </AnimatePresence>

          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: SPRING_MODAL }}
            exit={{ opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18 } }}
            role="status"
            className={`pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${toneClass}`}
          >
            <div className="flex items-center gap-2">
              {!isOnline ? (
                <WifiOff className="h-4 w-4 shrink-0" />
              ) : syncing ? (
                <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
              ) : conflictCount > 0 ? (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              ) : pendingCount > 0 ? (
                <Database className="h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              )}
              <span>{statusText}</span>
            </div>

            <div className="flex items-center gap-1.5 ml-auto">
              {isOnline && pendingCount > 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => onSyncNow()}
                  className="px-2 py-1 rounded-lg bg-black/15 hover:bg-black/25 text-[11px] font-semibold cursor-pointer"
                >
                  Sync
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  className="px-2 py-1 rounded-lg bg-black/15 hover:bg-black/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>File ({items.length})</span>
                  {expanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              {isOnline && pendingCount === 0 && conflictCount === 0 && syncedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onClearSynced();
                  }}
                  aria-label="Effacer les éléments synchronisés"
                  className="p-1 rounded-lg bg-black/15 hover:bg-black/25 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
