import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, LogOut, Moon, Sun, X } from 'lucide-react';
import { PWAInstallButton } from '../../PWAInstallButton.tsx';
import { MODAL_BACKDROP, SPRING_MODAL } from '../../../lib/motion.ts';
import type { WorkspaceSnapshot } from '../../../types/erp.ts';
import type { NAV_ITEMS, NavTab } from './navItems.ts';

interface Props {
  open: boolean;
  workspace: WorkspaceSnapshot | null;
  stationId: string;
  visibleNavItems: typeof NAV_ITEMS;
  activeTab: NavTab;
  criticalStockCount: number;
  isDark: boolean;
  onClose: () => void;
  onStationSwitch: (stationId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onLogout: () => void;
  onToggleDark: () => void;
}

export function MobileMenu({ open, workspace, stationId, visibleNavItems, activeTab,
  criticalStockCount, isDark, onClose, onStationSwitch, onNavigate, onLogout, onToggleDark }: Props) {
  return (
        <AnimatePresence>
          {open && (
            <motion.div
              variants={MODAL_BACKDROP}
              initial="initial"
              animate="animate"
              exit="exit"
              className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm"
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0, transition: SPRING_MODAL }}
                exit={{ y: '100%', transition: { duration: 0.2 } }}
                className="w-full max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#131A26] erp-modal p-5 pb-8 space-y-4"
              >
                <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-base text-slate-900 dark:text-white">
                    Stations, Profils & Modules
                  </span>
                  <button
                    type="button"
                    onClick={() => onClose()}
                    aria-label="Fermer le menu"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  <select
                    value={workspace?.activeStationId ?? stationId}
                    onChange={(e) => onStationSwitch(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                  >
                    {(workspace?.stations ?? []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.commune})
                      </option>
                    ))}
                  </select>


                </div>

                <div className="grid grid-cols-1 gap-2">
                  {visibleNavItems.slice(3).map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const invAlertCount =
                      item.id === 'inventory' && workspace?.plan?.entitlements?.allowInventoryModule
                        ? criticalStockCount
                        : 0;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          onNavigate(item.id);
                          onClose();
                        }}
                        className={`min-h-[48px] flex items-center justify-between gap-3 px-4 rounded-xl text-sm font-medium ${active
                          ? 'bg-cyan-500/15 border border-cyan-500/35 text-cyan-400'
                          : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-700 dark:text-slate-200'
                          }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </span>
                        {invAlertCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-rose-500">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{invAlertCount}</span>
                          </span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>

                <div className="pt-2 space-y-2.5 border-t border-slate-200 dark:border-white/[0.08]">
                  <PWAInstallButton />
                  <button type="button" onClick={onLogout} className="w-full min-h-[40px] px-3 rounded-xl text-xs text-rose-500 inline-flex items-center gap-2"><LogOut className="w-4 h-4" />Déconnexion</button>
                  <button
                    type="button"
                    onClick={onToggleDark}
                    className="w-full min-h-[44px] flex items-center justify-between px-4 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    <span>{isDark ? 'Mode sombre actif' : 'Mode clair actif'}</span>
                    {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

  );
}
