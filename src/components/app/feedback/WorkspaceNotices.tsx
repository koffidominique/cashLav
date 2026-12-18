import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface Props {
  showSuspended: boolean;
  errorMsg: string;
  smsNotice: { failed: boolean; message: string } | null;
  onCloseError: () => void;
  onCloseSms: () => void;
}

export function WorkspaceNotices({ showSuspended, errorMsg, smsNotice, onCloseError, onCloseSms }: Props) {
  return <>
            {showSuspended && (
              <div className="mb-5 rounded-xl bg-rose-500/15 border border-rose-500/40 shadow-[0_12px_28px_-10px_rgba(244,63,94,0.35)] px-4 py-3 text-xs font-medium text-rose-500">
                Compte entreprise suspendu par le SuperAdmin WashFlow : toutes les opérations sont bloquées jusqu’à réactivation.
              </div>
            )}

            <AnimatePresence>
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.98 }}
                  className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/35 shadow-[0_12px_28px_-10px_rgba(244,63,94,0.3)] px-4 py-3 text-xs font-medium text-rose-500 flex items-center justify-between gap-3"
                >
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => onCloseError()}
                    className="text-rose-400 hover:text-rose-200 cursor-pointer"
                  >
                    Fermer
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {smsNotice && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  role="status"
                  className={`mb-5 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${smsNotice.failed ? 'bg-rose-500/10 border-rose-500/35 text-rose-500' : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'}`}
                >
                  <span>{smsNotice.message}</span>
                  <button type="button" onClick={() => onCloseSms()} className="cursor-pointer hover:underline">Fermer</button>
                </motion.div>
              )}
            </AnimatePresence>

  </>;
}
