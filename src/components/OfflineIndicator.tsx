import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Database, RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { OfflineCashQueueItem } from '../lib/offlineCashQueue.ts';
import { SPRING_MODAL } from '../lib/motion.ts';
import { OfflineQueueDrawer } from '../features/offline/components/OfflineQueueDrawer.tsx';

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
              <OfflineQueueDrawer
                items={items}
                isOnline={isOnline}
                pendingCount={pendingCount}
                syncedCount={syncedCount}
                syncing={syncing}
                onSyncNow={onSyncNow}
                onRetryItem={onRetryItem}
                onRemoveItem={onRemoveItem}
                onClearSynced={onClearSynced}
                onClose={() => setExpanded(false)}
              />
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
                  {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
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
