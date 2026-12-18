import React from 'react';
import { motion } from 'framer-motion';
import { formatFCFA, type VehicleCategory, type WorkspaceSnapshot } from '../../types/erp.ts';

interface Props {
  workspace: WorkspaceSnapshot;
  category: VehicleCategory;
  servicePackageId: string;
  setServicePackageId: (id: string) => void;
}

export function QuickPackageSelector({ workspace, category, servicePackageId, setServicePackageId }: Props) {
  return (
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Formule de lavage
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {workspace.packages.map((pkg) => {
                const selected = pkg.id === servicePackageId;
                return (
                  <motion.button
                    key={pkg.id}
                    type="button"
                    whileHover={{ scale: 1.015, y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setServicePackageId(pkg.id)}
                    className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${selected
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

  );
}
