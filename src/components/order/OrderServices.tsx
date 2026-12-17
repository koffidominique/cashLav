import React from 'react';
import { motion } from 'framer-motion';
import { formatFCFA, type WorkspaceSnapshot } from '../../types/erp.ts';
import type { useOrderForm } from './useOrderForm.ts';

export function OrderServices({ form, workspace }: { form: ReturnType<typeof useOrderForm>; workspace: WorkspaceSnapshot }) {
  const { category, packageId, setPackageId, extraOptionIds, toggleOption } = form;
  return <>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Formule de lavage
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {workspace.packages.map((pkg) => {
                const selected = pkg.id === packageId;
                return (
                  <motion.button
                    key={pkg.id}
                    type="button"
                    whileHover={{ scale: 1.015, y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setPackageId(pkg.id)}
                    className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
                      selected
                        ? 'bg-cyan-500/12 border-cyan-500 shadow-[0_10px_24px_-8px_rgba(6,182,212,0.45)]'
                        : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {pkg.name}
                      </span>
                      <span className="text-xs font-mono tabular-nums font-bold text-cyan-600 dark:text-cyan-400">
                        {formatFCFA(pkg.pricesFCFA[category])}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {pkg.durationMinutes} min · {pkg.description}
                    </p>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Options supplémentaires
            </label>
            <div className="flex flex-wrap gap-2">
              {workspace.options.map((opt) => {
                const active = extraOptionIds.includes(opt.id);
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => toggleOption(opt.id)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-[0_6px_14px_-4px_rgba(6,182,212,0.35)]'
                        : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.name} · +{formatFCFA(opt.priceFCFA)}
                  </motion.button>
                );
              })}
            </div>
          </div>
  </>;
}
