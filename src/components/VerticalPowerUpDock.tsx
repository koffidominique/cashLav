import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Zap } from 'lucide-react';
import type { ReceiptDocumentData } from '../lib/receiptExport.ts';
import {
  BADGE_POP,
  BUTTON_TAP,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  STAGGER_CONTAINER_SPRING,
  STAGGER_ITEM_SPRING,
} from '../lib/motion.ts';
import { LiveIcon } from './LiveIcon.tsx';
import { PowerUpMobileDrawer } from './app/powerup/PowerUpMobileDrawer.tsx';
import {
  buildPrimordialPowerUps,
  TONE_BADGE_STYLES,
  TONE_ICON_STYLES,
  type PowerUpActionItem,
  type PowerUpTargetTab,
} from './app/powerup/powerUpItems.ts';
import type { WashTicket, WorkspaceSnapshot } from '../types/erp.ts';

export { buildPrimordialPowerUps };
export type { PowerUpActionItem, PowerUpTargetTab };

interface VerticalPowerUpDockProps {
  workspace: WorkspaceSnapshot;
  activeTab: string;
  criticalStockCount: number;
  isOnline: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onQuickTicket: (packageId?: string) => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (doc: ReceiptDocumentData) => void;
  onNavigate: (tab: PowerUpTargetTab) => void;
}

export const VerticalPowerUpDock: React.FC<VerticalPowerUpDockProps> = ({
  workspace,
  activeTab,
  criticalStockCount,
  isOnline,
  mobileOpen,
  onCloseMobile,
  onQuickTicket,
  onOpenCheckout,
  onOpenReceipt,
  onNavigate,
}) => {
  const [expanded, setExpanded] = useState(false);

  const items = useMemo(
    () =>
      buildPrimordialPowerUps({
        workspace,
        activeTab,
        criticalStockCount,
        isOnline,
        onQuickTicket,
        onOpenCheckout,
        onOpenReceipt,
        onNavigate,
      }),
    [
      workspace,
      activeTab,
      criticalStockCount,
      isOnline,
      onQuickTicket,
      onOpenCheckout,
      onOpenReceipt,
      onNavigate,
    ]
  );

  if (workspace.access?.redacted.length) return null;

  return (
    <>
      {/* Desktop & Tablet Vertical Power-Up Rail */}
      <motion.aside
        aria-label="Barre verticale Power-Up des services primordiaux"
        initial={{ x: 72, opacity: 0 }}
        animate={{ x: 0, opacity: 1, transition: SPRING_GENTLE }}
        className={`hidden md:flex fixed right-3.5 top-1/2 -translate-y-1/2 z-30 flex-col items-stretch rounded-2xl bg-white/92 dark:bg-[#101622]/94 backdrop-blur-md erp-surface p-2 transition-[width] duration-200 ${
          expanded ? 'w-64' : 'w-[62px]'
        }`}
      >
        <motion.button
          type="button"
          whileTap={BUTTON_TAP}
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          title={expanded ? 'Réduire Power-Up' : 'Déplier les libellés Power-Up'}
          className={`min-h-[38px] mb-2 rounded-xl px-2 flex items-center ${
            expanded ? 'justify-between' : 'justify-center'
          } bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-cyan-500/45 transition-colors cursor-pointer`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <LiveIcon icon={Zap} className="w-3.5 h-3.5 text-cyan-500 shrink-0" idle="pulse" />
            {expanded && <span className="truncate">Power-Up</span>}
          </span>
          <motion.span
            className="inline-flex"
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={SPRING_SNAPPY}
          >
            <ChevronLeft className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </motion.span>
        </motion.button>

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
                whileHover={item.disabled ? undefined : { x: -3, scale: 1.05 }}
                whileTap={item.disabled ? undefined : { scale: 0.95 }}
                transition={SPRING_SNAPPY}
                type="button"
                disabled={item.disabled}
                onClick={item.onTrigger}
                aria-label={`${item.label} — ${item.subtitle}`}
                className={`group relative flex items-center ${
                  expanded ? 'justify-start gap-3 px-2.5 py-2' : 'justify-center p-1'
                } min-h-[44px] rounded-xl border transition-all disabled:opacity-40 cursor-pointer ${
                  item.isActive
                    ? 'bg-cyan-500/10 border-cyan-500/45 shadow-[0_8px_20px_-8px_rgba(6,182,212,0.45)]'
                    : 'bg-transparent border-transparent hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                }`}
              >
                <span
                  className={`relative w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-all ${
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
                        className={`absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-md text-[10px] font-mono tabular-nums font-bold flex items-center justify-center shadow-sm ${
                          TONE_BADGE_STYLES[item.tone]
                        }`}
                      >
                        {item.badgeCount}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>

                {expanded ? (
                  <span className="min-w-0 text-left">
                    <span className="block text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {item.label}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </span>
                  </span>
                ) : (
                  <span
                    role="tooltip"
                    className="pointer-events-none opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-150 absolute right-full mr-3 px-3 py-2 rounded-xl bg-white dark:bg-[#131A26] erp-modal text-left whitespace-nowrap shadow-xl z-40"
                  >
                    <span className="block text-xs font-semibold text-slate-900 dark:text-white">
                      {item.label}
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </span>
                  </span>
                )}
              </motion.button>
            );
          })}
        </motion.div>
      </motion.aside>

      <PowerUpMobileDrawer open={mobileOpen} items={items} onClose={onCloseMobile} />
    </>
  );
};
