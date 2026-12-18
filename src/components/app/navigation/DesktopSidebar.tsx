import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, LogOut, MapPin, Moon, Sun } from 'lucide-react';
import { PWAInstallButton } from '../../PWAInstallButton.tsx';
import { LiveIcon } from '../../LiveIcon.tsx';
import { appLogoOf, appNameOf } from '../../../lib/branding.ts';
import { EASE_IN_OUT_SINE, SPRING_SNAPPY } from '../../../lib/motion.ts';
import type { SessionContext } from '../../../lib/api.ts';
import type { WorkspaceSnapshot } from '../../../types/erp.ts';
import type { NAV_ITEMS, NavTab } from './navItems.ts';

interface Props {
  workspace: WorkspaceSnapshot | null;
  sessionCtx: SessionContext;
  visibleNavItems: typeof NAV_ITEMS;
  activeTab: NavTab;
  criticalStockCount: number;
  isOnline: boolean;
  isDark: boolean;
  onNewStation: () => void;
  onStationSwitch: (stationId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onLogout: () => void;
  onToggleDark: () => void;
}

export function DesktopSidebar({ workspace, sessionCtx, visibleNavItems, activeTab,
  criticalStockCount, isOnline, isDark, onNewStation, onStationSwitch,
  onNavigate, onLogout, onToggleDark }: Props) {
  const reducedMotion = useReducedMotion();

  return (
        <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#101622] border-r border-slate-200 dark:border-white/[0.10] shadow-[10px_0_32px_-12px_rgba(2,6,23,0.12)] dark:shadow-[14px_0_40px_-10px_rgba(0,0,0,0.75)] px-4 py-5 justify-between overflow-y-auto z-20">
          <div className="space-y-5">
            <div className="px-2">
              <div className="flex items-center gap-2.5">
                <div className="brand-conic-frame brand-conic-static w-10 h-10 rounded-2xl shrink-0">
                  <div className="brand-conic-inner rounded-[14px] bg-white overflow-hidden flex items-center justify-center">
                    <img src={appLogoOf(workspace?.tenant)} alt="" className="w-full h-full object-contain p-0.5" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                    {appNameOf(workspace?.tenant)}
                    <span className="ml-1.5 align-middle inline-flex items-center rounded-md bg-cyan-500/12 border border-cyan-500/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-cyan-600 dark:text-cyan-300">
                      ERP
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {workspace?.tenant?.name ?? 'Lagunes Auto Clean CI'}
                  </div>
                </div>
              </div>
            </div>

            {/* Station & Context Switchers */}
            <div className="space-y-2.5 px-1">
              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-cyan-500" /> Station active
                  </span>
                  {(sessionCtx.actorRole === 'TENANT_ADMIN' ||
                    sessionCtx.actorRole === 'SUPERADMIN') && (
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        disabled={!isOnline}
                        onClick={() => onNewStation()}
                        className="text-cyan-500 hover:underline disabled:opacity-45 cursor-pointer"
                      >
                        + Station
                      </motion.button>
                    )}
                </div>
                <select
                  value={workspace?.activeStationId ?? sessionCtx.stationId}
                  onChange={(e) => onStationSwitch(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                >
                  {(workspace?.stations ?? []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.commune})
                    </option>
                  ))}
                </select>
              </div>




              <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1">{sessionCtx.actorEmail} · {sessionCtx.actorRole}</div>
            </div>

            <nav className="space-y-1.5" aria-label="Navigation principale">
              {visibleNavItems.map((item, navIndex) => {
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
                    whileHover={{ x: active ? 0 : 3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onNavigate(item.id)}
                    className={`relative w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${active
                      ? 'text-cyan-600 dark:text-cyan-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-indicator"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-cyan-500/12 border border-cyan-500/35 shadow-[0_6px_18px_-6px_rgba(6,182,212,0.45)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3 min-w-0">
                      <LiveIcon
                        icon={Icon}
                        className="w-4 h-4 shrink-0"
                        idle="none"
                        delay={navIndex * 0.04}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {invAlertCount > 0 && (
                      <motion.span
                        title={`${invAlertCount} stock(s) critique(s)`}
                        data-critical-pulse={reducedMotion ? 'off' : 'on'}
                        initial={reducedMotion ? false : { scale: 0.9, opacity: 0.85 }}
                        animate={
                          reducedMotion
                            ? { scale: 1, opacity: 1 }
                            : {
                                scale: [1, 1.06, 1],
                                opacity: [1, 0.84, 1],
                              }
                        }
                        transition={
                          reducedMotion
                            ? undefined
                            : { duration: 2.2, repeat: Infinity, ease: EASE_IN_OUT_SINE }
                        }
                        className="relative z-10 inline-flex items-center gap-1 rounded-md bg-rose-500/12 border border-rose-500/30 px-1.5 py-0.5 text-xs font-mono tabular-nums font-bold text-rose-500 shrink-0 shadow-[0_0_12px_-4px_rgba(244,63,94,0.45)]"
                      >
                        <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                          {!reducedMotion && (
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                          )}
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-500" />
                        </span>
                        <LiveIcon
                          icon={AlertTriangle}
                          className="w-3.5 h-3.5"
                          idle="wiggle"
                          hoverable={false}
                        />
                        <span>{invAlertCount}</span>
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-white/[0.10]">
            {workspace && (
              <div className="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Plan {workspace.plan.name}</span>
                <span className="font-mono">
                  {workspace.access?.stationsComplete === false ? `${workspace.stations.length} site(s) autorisé(s)` : `${workspace.stations.length}/${workspace.plan.entitlements.maxStations} sites`}
                </span>
              </div>
            )}
            <PWAInstallButton />
            <button type="button" onClick={onLogout} className="w-full min-h-[40px] px-3 rounded-xl text-xs text-rose-500 inline-flex items-center gap-2"><LogOut className="w-4 h-4" />Déconnexion</button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.015, y: -1 }}
              whileTap={{ scale: 0.98 }}
              onClick={onToggleDark}
              className="w-full min-h-[44px] flex items-center justify-between px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <span>{isDark ? 'Mode sombre actif' : 'Mode clair actif'}</span>
              {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
            </motion.button>
          </div>
        </aside>

  );
}
