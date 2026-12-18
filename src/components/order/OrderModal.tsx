import React from 'react';
import { motion } from 'framer-motion';
import { WifiOff, X } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL } from '../../lib/motion.ts';
import { formatFCFA } from '../../types/erp.ts';
import type { OrderModalProps } from './orderTypes.ts';
import { useOrderForm } from './useOrderForm.ts';
import { OrderVehicleFields, OrderClientAndAssignment } from './OrderVehicleAndClient.tsx';
import { OrderServices } from './OrderServices.tsx';

export function OrderModal(props: OrderModalProps) {
  const { workspace, onClose } = props;
  const form = useOrderForm(props);
  const { handleSubmit, isOnline, error, submitting, totalPrice, bayId } = form;
  return (
    <motion.div
      variants={MODAL_BACKDROP}
      initial="initial"
      animate="animate"
      exit="exit"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
    >
      <motion.div
        variants={MODAL_PANEL}
        initial="initial"
        animate="animate"
        exit="exit"
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Nouvelle commande · {workspace.stations.find((s) => s.id === workspace.activeStationId)?.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total indicatif · confirmation par le serveur
            </p>
          </div>
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {!isOnline && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs text-amber-500 font-medium flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Hors-ligne : veuillez patienter jusqu’au retour de la connexion avant d’enregistrer.</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-500 font-medium">
              {error}
            </div>
          )}
          <OrderVehicleFields form={form} />
          <OrderServices form={form} workspace={workspace} />
          <OrderClientAndAssignment form={form} />

          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total estimé (Espèces uniquement)
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(totalPrice)}
              </div>
            </div>

            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={submitting || !isOnline}
              className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-sm erp-cta-cyan whitespace-nowrap cursor-pointer"
            >
              {submitting
                ? 'Enregistrement...'
                : bayId
                  ? 'Démarrer le lavage'
                  : 'Ajouter à la file'}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}
