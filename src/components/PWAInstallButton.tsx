import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  MODAL_BACKDROP,
  MODAL_PANEL,
} from '../lib/motion.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  return (
    <>
      {isInstallable ? (
        <motion.button
          whileHover={BUTTON_HOVER}
          whileTap={BUTTON_TAP}
          type="button"
          onClick={install}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 border border-cyan-500/35 shadow-[0_8px_20px_-6px_rgba(6,182,212,0.35)] px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{compact ? 'Installer' : 'Installer l’application'}</span>
        </motion.button>
      ) : (
        <motion.button
          whileHover={{ scale: 1.015, y: -1 }}
          whileTap={BUTTON_TAP}
          type="button"
          onClick={() => setShowGuide(true)}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isIOS ? <Share className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
          <span>{isIOS ? 'Installer sur iPhone' : compact ? 'App PWA' : 'Installer l’app (PWA)'}</span>
        </motion.button>
      )}

      <AnimatePresence>
        {showGuide && (
          <motion.div
            variants={MODAL_BACKDROP}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          >
            <motion.div
              variants={MODAL_PANEL}
              initial="initial"
              animate="animate"
              exit="exit"
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Installer IvoireWash (PWA)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Fermer"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {isIOS ? (
                <ol className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  <li>1. Appuyez sur le bouton <strong>Partager</strong> dans la barre Safari.</li>
                  <li>2. Faites défiler et sélectionnez <strong>Sur l’écran d’accueil</strong>.</li>
                  <li>3. Confirmez pour lancer IvoireWash en plein écran hors-ligne.</li>
                </ol>
              ) : (
                <ol className="mt-4 space-y-3 text-sm text-slate-600 dark:text-slate-300">
                  <li>1. Ouvrez le menu du navigateur (<strong>⋮</strong> sur Android/Chrome ou icône d’installation dans la barre d’adresse).</li>
                  <li>2. Sélectionnez <strong>Installer IvoireWash ERP</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.</li>
                  <li>3. L’application s’exécute ensuite comme une application native avec cache hors-ligne.</li>
                </ol>
              )}
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm erp-cta-cyan cursor-pointer"
              >
                Compris
              </motion.button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
