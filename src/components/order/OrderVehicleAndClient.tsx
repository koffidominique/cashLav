import React from 'react';
import { motion } from 'framer-motion';
import { Award } from 'lucide-react';
import { VEHICLE_CATEGORY_LABELS, type VehicleCategory } from '../../types/erp.ts';
import type { useOrderForm } from './useOrderForm.ts';

const CATEGORIES: VehicleCategory[] = ['BERLINE', 'SUV_4X4', 'PICKUP', 'MOTO', 'MINICAR'];

type Form = ReturnType<typeof useOrderForm>;

export function OrderVehicleFields({ form }: { form: Form }) {
  const { licensePlate, vehicleModel, handlePlateChange, setVehicleModel, loyaltyMatch,
    isLoyaltyFree, category, setCategory } = form;
  return <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Plaque d’immatriculation *
              </label>
              <input
                type="text"
                value={licensePlate}
                onChange={(e) => handlePlateChange(e.target.value)}
                placeholder="Ex: AA-482-CI"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Marque & Modèle
              </label>
              <input
                type="text"
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                placeholder="Ex: Toyota RAV4"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {loyaltyMatch && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 shadow-[0_8px_20px_-8px_rgba(6,182,212,0.35)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5 text-cyan-700 dark:text-cyan-300">
                <Award className="w-4 h-4 shrink-0" />
                <span>
                  Client fidèle : <strong>{loyaltyMatch.clientName}</strong> ({loyaltyMatch.washCount} passages)
                </span>
              </div>
              <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-300 shrink-0">
                {isLoyaltyFree ? '10e lavage offert' : `${loyaltyMatch.washCount % 10}/10`}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Gabarit du véhicule
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {CATEGORIES.map((cat) => (
                <motion.button
                  key={cat}
                  type="button"
                  whileHover={{ scale: 1.03, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    category === cat
                      ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.4)]'
                      : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {VEHICLE_CATEGORY_LABELS[cat]}
                </motion.button>
              ))}
            </div>
          </div>
  </>;
}

export function OrderClientAndAssignment({ form }: { form: Form }) {
  const { clientName, setClientName, clientPhone, setClientPhone, bayId, setBayId,
    washerId, setWasherId, freeBays, availableWashers } = form;
  return <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Nom du client
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex: M. Konan"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Téléphone (+225)
              </label>
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Affectation baie
              </label>
              <select
                value={bayId}
                onChange={(e) => setBayId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
              >
                <option value="">Mettre en file d’attente</option>
                {freeBays.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} · {b.bayType} (Libre)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Laveur de la station
              </label>
              <select
                value={washerId}
                onChange={(e) => setWasherId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
              >
                <option value="">Non assigné</option>
                {availableWashers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.fullName} ({w.status === 'DISPONIBLE' ? 'Disponible' : 'En poste'})
                  </option>
                ))}
              </select>
            </div>
          </div>
  </>;
}
