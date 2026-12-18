import React from 'react';
import { motion } from 'framer-motion';
import { Plus, Zap } from 'lucide-react';
import { appLogoOf, appNameOf } from '../../../lib/branding.ts';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import type { WorkspaceSnapshot } from '../../../types/erp.ts';
import { NAV_ITEMS, type NavTab } from './navItems.ts';

interface Props {
  workspace: WorkspaceSnapshot | null;
  activeTab: NavTab;
  isOnline: boolean;
  onOpenPowerUp: () => void;
  onNewTicket: () => void;
}

export function AppHeader({ workspace, activeTab, isOnline, onOpenPowerUp, onNewTicket }: Props) {
  const activeStation = workspace?.stations?.find((s) => s.id === workspace?.activeStationId);
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  return (
          <header className="sticky top-0 z-30 h-14 sm:h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.10] shadow-[0_8px_24px_-12px_rgba(2,6,23,0.18)] dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="lg:hidden flex items-center gap-2 shrink-0">
                <span className="brand-conic-frame brand-conic-static w-8 h-8 rounded-xl">
                  <span className="brand-conic-inner rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                    <img src={appLogoOf(workspace?.tenant)} alt="" className="w-full h-full object-contain p-0.5" />
                  </span>
                </span>
                <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
                  {appNameOf(workspace?.tenant)}
                </span>
              </span>
              <span className="hidden lg:inline text-sm font-semibold text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
                · {activeStation?.name ?? 'Station'} · Espèces FCFA
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeTab !== 'superadmin' && workspace && !workspace.access?.redacted.length && (
                <motion.button
                  type="button"
                  whileTap={BUTTON_TAP}
                  onClick={() => onOpenPowerUp()}
                  aria-label="Ouvrir Power-Up Services Primordiaux"
                  className="md:hidden min-h-[40px] px-2.5 rounded-xl erp-surface-sub bg-white dark:bg-[#131A26] text-xs font-semibold text-cyan-600 dark:text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>Power-Up</span>
                </motion.button>
              )}
              {activeTab !== 'superadmin' && (
                <motion.button
                  type="button"
                  whileHover={BUTTON_HOVER}
                  whileTap={BUTTON_TAP}
                  disabled={!workspace || !isOnline || workspace.tenant?.status === 'SUSPENDED'}
                  onClick={() => onNewTicket()}
                  className="min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-cyan inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Nouveau lavage</span>
                </motion.button>
              )}
            </div>
          </header>

  );
}
