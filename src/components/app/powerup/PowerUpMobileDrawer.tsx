import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Zap } from 'lucide-react';
import {
  BADGE_POP,
  BUTTON_TAP,
  MODAL_BACKDROP,
  PANEL_SLIDE_RIGHT,
  STAGGER_CONTAINER_SPRING,
  STAGGER_ITEM_SPRING,
} from '../../../lib/motion.ts';
import { LiveIcon } from '../../LiveIcon.tsx';
import {
  TONE_BADGE_STYLES,
  TONE_ICON_STYLES,
  type PowerUpActionItem,
} from './powerUpItems.ts';

interface Props {
  open: boolean;
  items: PowerUpActionItem[];
  onClose: () => void;
}

export function PowerUpMobileDrawer({ open, items, onClose }: Props) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={MODAL_BACKDROP}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={onClose}
          className="md:hidden fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-sm p-3"
        >
          <motion.div
            variants={PANEL_SLIDE_RIGHT}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            aria-label="Power-Up Services Primordiaux"
            className="w-72 max-w-full max-h-[84vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <LiveIcon icon={Zap} className="w-4 h-4 text-cyan-500" idle="pulse" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Power-Up · Services
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer Power-Up"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <motion.div
              variants={STAGGER_CONTAINER_SPRING}
              initial="hidden"
              animate="visible"
              className="flex flex-col items-stretch gap-2"
            >
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <motion.button
                    key={item.id}
                    variants={STAGGER_ITEM_SPRING}
                    whileHover={item.disabled ? undefined : { x: -2, scale: 1.02 }}
                    whileTap={item.disabled ? undefined : BUTTON_TAP}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => {
                      item.onTrigger();
                      onClose();
                    }}
                    className={`group min-h-[52px] flex items-center gap-3 px-3 py-2 rounded-xl border text-left disabled:opacity-40 cursor-pointer ${
                      item.isActive
                        ? 'bg-cyan-500/12 border-cyan-500/45'
                        : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub'
                    }`}
                  >
                    <span
                      className={`relative w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        TONE_ICON_STYLES[item.tone]
                      }`}
                    >
                      <LiveIcon icon={Icon} className="w-4.5 h-4.5" idle={item.idle ?? 'none'} />
                      <AnimatePresence>
                        {item.badgeCount !== undefined && item.badgeCount > 0 && (
                          <motion.span
                            key={item.badgeCount}
                            variants={BADGE_POP}
                            initial="initial"
                            animate="animate"
                            exit="exit"
                            className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-md text-[10px] font-mono tabular-nums font-bold flex items-center justify-center ${
                              TONE_BADGE_STYLES[item.tone]
                            }`}
                          >
                            {item.badgeCount}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </span>
                    </span>
                  </motion.button>
                );
              })}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
