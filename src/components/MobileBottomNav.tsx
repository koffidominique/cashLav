import React from 'react';
import { motion } from 'framer-motion';
import { LayoutDashboard, CarFront, Plus, Banknote, Menu } from 'lucide-react';
import { BUTTON_TAP, SPRING_SNAPPY } from '../lib/motion.ts';

type MobileTab = 'dashboard' | 'bays' | 'new-ticket' | 'cash' | 'menu';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  criticalStockCount?: number;
  onMenuOpen: () => void;
}

const MOBILE_TABS: Array<{
  id: MobileTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Accueil', icon: LayoutDashboard },
  { id: 'bays', label: 'Lavages', icon: CarFront },
  { id: 'new-ticket', label: 'Nouvelle commande', icon: Plus },
  { id: 'cash', label: 'Caisse', icon: Banknote },
  { id: 'menu', label: 'Menu', icon: Menu },
];

export function MobileBottomNav({
  activeTab,
  onTabChange,
  criticalStockCount = 0,
  onMenuOpen,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#101622]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/[0.10] shadow-[0_-12px_30px_-10px_rgba(2,6,23,0.4)] pb-safe"
    >
      <div className="grid grid-cols-5 h-16 items-center px-2">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          const isNewTicket = tab.id === 'new-ticket';
          return (
            <motion.button
              key={tab.id}
              type="button"
              whileTap={BUTTON_TAP}
              onClick={() => {
                if (tab.id === 'new-ticket') {
                  onTabChange('new-ticket');
                } else if (tab.id === 'menu') {
                  onMenuOpen();
                } else {
                  onTabChange(tab.id);
                }
              }}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-cyan-500'
                  : 'text-slate-500 dark:text-slate-400'
              } ${isNewTicket ? 'px-1' : 'px-2'}`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-tab-bar"
                  transition={SPRING_SNAPPY}
                  className="absolute top-0 w-8 h-0.5 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.8)]"
                />
              )}
              <Icon className={`w-5 h-5 shrink-0 ${isNewTicket ? 'mt-0.5' : ''}`} />
              <span className={isNewTicket ? 'leading-[16px]' : 'leading-none'}>{tab.label}</span>
              {criticalStockCount > 0 && tab.id === 'cash' && (
                <span className="absolute top-1 right-1 inline-flex items-center gap-1 text-[10px] font-mono tabular-nums font-bold text-rose-500 shrink-0">
                  <span>{criticalStockCount}</span>
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
