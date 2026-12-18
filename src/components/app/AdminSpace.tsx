import React, { lazy } from 'react';
import { MotionConfig } from 'framer-motion';
import { LogOut, Moon, Sun } from 'lucide-react';
import type { SessionContext } from '../../lib/api.ts';

const SuperAdminView = lazy(() => import('../SuperAdminView.tsx').then(m => ({ default: m.SuperAdminView })));

interface Props {
  sessionCtx: SessionContext;
  isDark: boolean;
  isSuspended: boolean;
  onLogout: () => void;
  onToggleDark: () => void;
  onInspectTenant: (tenantId: string, stationId?: string) => void;
  onPlansChanged: () => void;
}

export function AdminSpace({ sessionCtx, isDark, isSuspended, onLogout, onToggleDark, onInspectTenant, onPlansChanged }: Props) {
  return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
          <header className="sticky top-0 z-30 h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.10] px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="brand-conic-frame brand-conic-static w-9 h-9 rounded-xl shrink-0">
                <div className="brand-conic-inner rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                  <img src="/images/washpilot-mark.png" alt="" className="w-full h-full object-contain p-0.5" />
                </div>
              </div>
              <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">WashPilot SuperAdmin</span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">Console du propriétaire de la plateforme · Espèces FCFA</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onLogout} className="min-h-[40px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer">
                <LogOut className="w-4 h-4" /> Déconnexion
              </button>
              <button type="button" onClick={onToggleDark} className="min-h-[44px] px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                {isDark ? 'Mode sombre actif' : 'Mode clair actif'}
                {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
              </button>
            </div>
          </header>
          <main className="flex-1 px-6 py-6 max-w-[1440px] w-full mx-auto">
            {isSuspended && (
              <div className="mb-5 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs font-medium text-rose-500">
                Compte entreprise suspendu par le SuperAdmin WashFlow.
              </div>
            )}
            <SuperAdminView
              sessionCtx={sessionCtx}
              onInspectTenant={onInspectTenant}
              onPlansChanged={onPlansChanged}
            />
          </main>
        </div>
      </MotionConfig>
  );
}
