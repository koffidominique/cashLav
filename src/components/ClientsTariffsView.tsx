import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Search } from 'lucide-react';
import { EASE_OUT_EXPO } from '../lib/motion.ts';
import type { SessionContext } from '../lib/api.ts';
import { CrmDirectoryPanel } from './CrmDirectoryPanel.tsx';
import {
  formatFCFA,
  VEHICLE_CATEGORY_LABELS,
  type VehicleCategory,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface ClientsTariffsViewProps {
  workspace: WorkspaceSnapshot;
  sessionCtx?: SessionContext;
}

const CATEGORIES: VehicleCategory[] = ['BERLINE', 'SUV_4X4', 'PICKUP', 'MOTO', 'MINICAR'];

export const ClientsTariffsView: React.FC<ClientsTariffsViewProps> = ({ workspace, sessionCtx }) => {
  const [query, setQuery] = useState('');
  const loyaltyEnabled = workspace.plan.entitlements.allowLoyaltyCRM;

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workspace.customers;
    return workspace.customers.filter(
      (c) =>
        c.licensePlate.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q) ||
        c.vehicleModel.toLowerCase().includes(q) ||
        c.clientPhone.toLowerCase().includes(q)
    );
  }, [query, workspace.customers]);

  return (
    <div className="space-y-6">
      {/* CRM métier canonique (customers / vehicles) — API Go */}
      {sessionCtx && loyaltyEnabled && (
        <CrmDirectoryPanel sessionCtx={sessionCtx} canEdit={loyaltyEnabled} />
      )}

      {/* Loyalty Directory */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE_OUT_EXPO } }}
        className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6"
      >
        {!loyaltyEnabled ? (
          <div className="py-6 text-center space-y-2">
            <Lock className="w-6 h-6 text-amber-500 mx-auto" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              CRM & Programme Fidélité non inclus ({workspace.plan.name})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Activez l’entitlement allowLoyaltyCRM sur ce plan depuis le portail SuperAdmin pour débloquer la carte fidélité 10e lavage offert.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  Clients & programme fidélité (10e lavage offert)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Base partagée entre les stations de {workspace.tenant.name}
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Plaque, nom ou téléphone..."
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-10 pr-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 pr-4 font-medium">Plaque</th>
                    <th className="py-3 pr-4 font-medium">Client</th>
                    <th className="py-3 pr-4 font-medium">Véhicule</th>
                    <th className="py-3 pr-4 font-medium">Carte fidélité</th>
                    <th className="py-3 text-right font-medium">Cumul espèces</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredCustomers.map((c) => {
                    const cycle = c.washCount % 10;
                    const nextFree = cycle === 9;
                    return (
                      <tr key={c.licensePlate} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03] transition-colors">
                        <td className="py-3.5 pr-4 font-mono font-semibold text-slate-900 dark:text-white">
                          {c.licensePlate}
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="text-slate-900 dark:text-white font-medium">{c.clientName}</div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {c.clientPhone}
                          </div>
                        </td>
                        <td className="py-3.5 pr-4 text-slate-600 dark:text-slate-300">
                          {c.vehicleModel} · {VEHICLE_CATEGORY_LABELS[c.category]}
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-2 font-mono text-xs">
                            <span
                              className={
                                nextFree
                                  ? 'text-emerald-500 font-semibold'
                                  : 'text-cyan-600 dark:text-cyan-400'
                              }
                            >
                              {nextFree ? 'Prochain lavage gratuit' : `${cycle}/10`}
                            </span>
                            <span className="text-slate-400">({c.washCount} total)</span>
                          </div>
                        </td>
                        <td className="py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatFCFA(c.totalSpentFCFA)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </motion.section>

      {/* Tariff Matrix */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } }}
        className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6"
      >
        <div className="mb-4">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Grille tarifaire officielle (FCFA)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tarifs appliqués automatiquement selon le gabarit lors de l’ouverture d’un ticket
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-4 font-medium">Formule</th>
                {CATEGORIES.map((cat) => (
                  <th key={cat} className="py-3 px-3 text-right font-medium whitespace-nowrap">
                    {VEHICLE_CATEGORY_LABELS[cat]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {workspace.packages.map((pkg) => (
                <tr key={pkg.id} className="hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                  <td className="py-3.5 pr-4">
                    <div className="font-medium text-slate-900 dark:text-white">{pkg.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {pkg.durationMinutes} min · Commission {pkg.commissionRatePercent}%
                    </div>
                  </td>
                  {CATEGORIES.map((cat) => (
                    <td
                      key={cat}
                      className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap"
                    >
                      {formatFCFA(pkg.pricesFCFA[cat])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.section>
    </div>
  );
};
