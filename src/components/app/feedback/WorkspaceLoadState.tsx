import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { PAGE_VARIANTS } from '../../../lib/motion.ts';

export function WorkspaceLoading({ tabDirection }: { tabDirection: number }) {
  return (
                  <motion.div
                    key="loading"
                    variants={PAGE_VARIANTS}
                    custom={tabDirection}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    role="status"
                    aria-label="Chargement des données"
                    className="grid grid-cols-2 lg:grid-cols-4 gap-4"
                  >
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-28 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse"
                      />
                    ))}
                  </motion.div>
  );
}

export function WorkspaceLoadError({ tabDirection, workspaceLoadError, onRetry }: {
  tabDirection: number; workspaceLoadError: string; onRetry: () => void;
}) {
  return (
                  <motion.section
                    key="workspace-load-error"
                    variants={PAGE_VARIANTS}
                    custom={tabDirection}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    role="alert"
                    className="mx-auto flex min-h-[260px] max-w-xl flex-col items-center justify-center rounded-2xl bg-white dark:bg-[#131A26] erp-surface px-6 py-10 text-center"
                  >

                      <>
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                          Impossible de charger l’espace
                        </h2>
                        <p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
                          {workspaceLoadError || 'Le serveur de données ne répond pas. Vérifiez la connexion puis réessayez.'}
                        </p>
                        <button
                          type="button"
                          onClick={onRetry}
                          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-slate-950 erp-cta-cyan transition-colors hover:bg-cyan-400"
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Réessayer
                        </button>
                      </>

                  </motion.section>
  );
}
