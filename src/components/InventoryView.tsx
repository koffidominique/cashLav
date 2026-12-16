import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, PackagePlus } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  formatInventoryQty,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface InventoryViewProps {
  workspace: WorkspaceSnapshot;
  onRestock: (
    itemId: string,
    payload: { quantityAdded: number; recordCashExpense: boolean },
    idempotencyKey: string
  ) => Promise<void>;
}

export const InventoryView: React.FC<InventoryViewProps> = ({ workspace, onRestock }) => {
  const isOnline = useOnlineStatus();
  const [restockTargetId, setRestockTargetId] = useState<string | null>(null);
  const [qtyAdd, setQtyAdd] = useState<number>(10);
  const [deductCash, setDeductCash] = useState(true);
  const [busy, setBusy] = useState(false);

  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const inventoryEnabled = workspace.plan.entitlements.allowInventoryModule;

  const handleSubmit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!isOnline || qtyAdd <= 0) return;
    setBusy(true);
    try {
      await onRestock(
        itemId,
        { quantityAdded: qtyAdd, recordCashExpense: deductCash },
        generateIdempotencyKey(`restock-${itemId}`)
      );
      setRestockTargetId(null);
    } finally {
      setBusy(false);
    }
  };

  if (!inventoryEnabled) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-amber-500 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Module Stocks verrouillé sur le plan {workspace.plan.name}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Ce droit (entitlement) est géré dynamiquement depuis le portail SuperAdmin sans modification applicative.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
          Stock produits & consommables · {activeStation?.name}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Déduction idempotente par lavage encaissé · Réapprovisionnement lié à la caisse espèces
        </p>
      </div>

      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
      >
        {workspace.inventory.map((item, idx) => {
          const isLow = item.quantityMilli <= item.minThresholdMilli;
          const pct = Math.min(
            100,
            Math.round((item.quantityMilli / Math.max(1, item.minThresholdMilli * 3)) * 100)
          );
          const isEditing = restockTargetId === item.id;

          return (
            <motion.div
              key={item.id}
              variants={STAGGER_ITEM}
              whileHover={CARD_HOVER_LIFT}
              className={`rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 flex flex-col justify-between space-y-4 ${
                isLow ? 'ring-1 ring-rose-500/35' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.name}
                  </h3>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      isLow ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {isLow ? 'Stock bas' : 'Nominal'}
                  </span>
                </div>

                <div className="mt-3 flex items-baseline justify-between font-mono tabular-nums">
                  <span className="text-2xl font-bold text-slate-900 dark:text-white">
                    {formatInventoryQty(item.quantityMilli, item.unit)}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Seuil : {formatInventoryQty(item.minThresholdMilli, item.unit)} · {formatFCFA(item.unitCostFCFA)}/{item.unit}
                  </span>
                </div>

                <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: pct / 100 }}
                    transition={{ duration: 0.5, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
                    style={{ transformOrigin: 'left' }}
                    className={`h-full w-full rounded-full ${
                      isLow ? 'bg-rose-500' : 'bg-cyan-500'
                    }`}
                  />
                </div>
              </div>

              {isEditing ? (
                <form
                  onSubmit={(e) => handleSubmit(e, item.id)}
                  className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={qtyAdd}
                      onChange={(e) => setQtyAdd(Math.max(1, Math.round(Number(e.target.value))))}
                      className="flex-1 min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500">{item.unit}</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deductCash}
                      onChange={(e) => setDeductCash(e.target.checked)}
                      className="rounded accent-cyan-500"
                    />
                    <span>Décaisser {formatFCFA(qtyAdd * item.unitCostFCFA)} en espèces</span>
                  </label>
                  <div className="flex gap-2">
                    <motion.button
                      whileTap={BUTTON_TAP}
                      type="button"
                      onClick={() => setRestockTargetId(null)}
                      className="flex-1 min-h-[40px] rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Annuler
                    </motion.button>
                    <motion.button
                      whileHover={BUTTON_HOVER}
                      whileTap={BUTTON_TAP}
                      type="submit"
                      disabled={busy || !isOnline}
                      className="flex-1 min-h-[40px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                    >
                      Valider
                    </motion.button>
                  </div>
                </form>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.015, y: -1 }}
                  whileTap={BUTTON_TAP}
                  type="button"
                  disabled={!isOnline}
                  onClick={() => {
                    setQtyAdd(10);
                    setRestockTargetId(item.id);
                  }}
                  className="w-full min-h-[42px] rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Réapprovisionner</span>
                </motion.button>
              )}
            </motion.div>
          );
        })}
      </motion.div>
    </div>
  );
};
