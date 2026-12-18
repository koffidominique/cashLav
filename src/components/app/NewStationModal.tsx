import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { BUTTON_HOVER, BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL } from '../../lib/motion.ts';
import type { WorkspaceSnapshot } from '../../types/erp.ts';

interface Props {
  showNewStationModal: boolean;
  workspace: WorkspaceSnapshot | null;
  newStationName: string;
  newStationCommune: string;
  isOnline: boolean;
  onClose: () => void;
  onNameChange: (value: string) => void;
  onCommuneChange: (value: string) => void;
  handleCreateStation: (event: React.FormEvent) => void;
}

export function NewStationModal({ showNewStationModal, workspace, newStationName, newStationCommune,
  isOnline, onClose, onNameChange, onCommuneChange, handleCreateStation }: Props) {
  return (
        <AnimatePresence>
          {showNewStationModal && (
            <motion.div
              variants={MODAL_BACKDROP}
              initial="initial"
              animate="animate"
              exit="exit"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
            >
              <motion.form
                variants={MODAL_PANEL}
                initial="initial"
                animate="animate"
                exit="exit"
                onSubmit={handleCreateStation}
                className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Ajouter une nouvelle station
                  </h2>
                  <button
                    type="button"
                    onClick={() => onClose()}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plafond actuel ({workspace?.plan?.name}) : {workspace?.stations?.length ?? 0} /{' '}
                  {workspace?.plan?.entitlements?.maxStations ?? 1} station(s).
                </p>
                <input
                  type="text"
                  value={newStationName}
                  onChange={(e) => onNameChange(e.target.value)}
                  placeholder="Nom (ex: Station Bingerville)"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
                <input
                  type="text"
                  value={newStationCommune}
                  onChange={(e) => onCommuneChange(e.target.value)}
                  placeholder="Commune (ex: Bingerville)"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
                <div className="flex justify-end gap-2 pt-2">
                  <motion.button
                    whileTap={BUTTON_TAP}
                    type="button"
                    onClick={() => onClose()}
                    className="min-h-[42px] px-4 rounded-xl erp-surface-sub text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Annuler
                  </motion.button>
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={!isOnline}
                    className="min-h-[42px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                  >
                    Créer la station
                  </motion.button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>

  );
}
