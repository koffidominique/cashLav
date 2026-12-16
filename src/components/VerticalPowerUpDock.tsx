import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Banknote,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Package,
  Printer,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { buildWashReceiptData, type ReceiptDocumentData } from '../lib/receiptExport.ts';
import {
  BADGE_POP,
  BUTTON_TAP,
  MODAL_BACKDROP,
  PANEL_SLIDE_RIGHT,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  STAGGER_CONTAINER_SPRING,
  STAGGER_ITEM_SPRING,
  type IconIdleMode,
} from '../lib/motion.ts';
import { LiveIcon } from './LiveIcon.tsx';
import type { WashTicket, WorkspaceSnapshot } from '../types/erp.ts';

export type PowerUpTargetTab = 'bays' | 'cash' | 'washers' | 'inventory';

export interface PowerUpActionItem {
  id: 'express' | 'bays' | 'cash' | 'washers' | 'inventory' | 'receipt';
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: 'cyan' | 'amber' | 'emerald' | 'indigo' | 'rose' | 'slate';
  /** Boucle de l'icône vivante (voir `IconIdleMode`). */
  idle?: IconIdleMode;
  badgeCount?: number;
  disabled?: boolean;
  isActive?: boolean;
  onTrigger: () => void;
}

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

const TONE_ICON_STYLES: Record<PowerUpActionItem['tone'], string> = {
  cyan: 'text-cyan-600 dark:text-cyan-300 bg-cyan-500/12 border-cyan-500/35 group-hover:border-cyan-400 group-hover:shadow-[0_10px_24px_-6px_rgba(6,182,212,0.5)]',
  amber:
    'text-amber-600 dark:text-amber-300 bg-amber-500/12 border-amber-500/35 group-hover:border-amber-400 group-hover:shadow-[0_10px_24px_-6px_rgba(245,158,11,0.45)]',
  emerald:
    'text-emerald-600 dark:text-emerald-300 bg-emerald-500/12 border-emerald-500/35 group-hover:border-emerald-400 group-hover:shadow-[0_10px_24px_-6px_rgba(16,185,129,0.5)]',
  indigo:
    'text-indigo-600 dark:text-indigo-300 bg-indigo-500/12 border-indigo-500/35 group-hover:border-indigo-400 group-hover:shadow-[0_10px_24px_-6px_rgba(99,102,241,0.45)]',
  rose: 'text-rose-600 dark:text-rose-300 bg-rose-500/15 border-rose-500/45 group-hover:border-rose-400 group-hover:shadow-[0_10px_24px_-6px_rgba(244,63,94,0.55)]',
  slate:
    'text-slate-700 dark:text-slate-200 bg-slate-500/10 border-slate-300 dark:border-white/15 group-hover:border-cyan-400/50 group-hover:shadow-[0_10px_24px_-6px_rgba(6,182,212,0.35)]',
};

const TONE_BADGE_STYLES: Record<PowerUpActionItem['tone'], string> = {
  cyan: 'bg-cyan-500 text-slate-950',
  amber: 'bg-amber-500 text-slate-950',
  emerald: 'bg-emerald-500 text-slate-950',
  indigo: 'bg-indigo-500 text-white',
  rose: 'bg-rose-600 text-white',
  slate: 'bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-950',
};

export function buildPrimordialPowerUps(params: {
  workspace: WorkspaceSnapshot;
  activeTab: string;
  criticalStockCount: number;
  isOnline: boolean;
  onQuickTicket: (packageId?: string) => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (doc: ReceiptDocumentData) => void;
  onNavigate: (tab: PowerUpTargetTab) => void;
}): PowerUpActionItem[] {
  const {
    workspace,
    activeTab,
    criticalStockCount,
    isOnline,
    onQuickTicket,
    onOpenCheckout,
    onOpenReceipt,
    onNavigate,
  } = params;

  const suspended = workspace.tenant.status === 'SUSPENDED';
  const expressPkg =
    workspace.packages.find((p) => p.id === 'pkg-express') ?? workspace.packages[0];
  const completPkg =
    workspace.packages.find((p) => p.id === 'pkg-complet') ?? workspace.packages[1];

  const freeBaysCount = workspace.bays.filter((b) => b.status === 'LIBRE').length;
  const activeWashCount = workspace.tickets.filter(
    (t) => t.status === 'EN_ATTENTE' || t.status === 'EN_LAVAGE' || t.status === 'FINITION'
  ).length;
  const readyTickets = workspace.tickets.filter((t) => t.status === 'PRET_A_ENCAISSER');
  const availableWashersCount = workspace.washers.filter(
    (w) => w.status === 'DISPONIBLE'
  ).length;
  const latestPaidTicket = workspace.tickets.find((t) => t.status === 'PAYE_ESPECES');
  const openCashSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const inventoryEnabled = workspace.plan.entitlements.allowInventoryModule;

  return [
    {
      id: 'express',
      label: 'Lavage Express',
      subtitle: `${freeBaysCount} baie${freeBaysCount > 1 ? 's' : ''} libre${freeBaysCount > 1 ? 's' : ''} · Ticket rapide`,
      icon: Droplets,
      tone: 'cyan',
      idle: 'pulse',
      badgeCount: freeBaysCount > 0 ? freeBaysCount : undefined,
      disabled: !isOnline || suspended,
      onTrigger: () => onQuickTicket(expressPkg?.id),
    },
    {
      id: 'bays',
      label: 'Baies & Lavage Complet',
      subtitle:
        activeTab === 'bays'
          ? 'Lancer un lavage complet'
          : `${activeWashCount} véhicule${activeWashCount > 1 ? 's' : ''} en piste`,
      icon: CarFront,
      tone: 'amber',
      idle: 'float',
      badgeCount: activeWashCount > 0 ? activeWashCount : undefined,
      isActive: activeTab === 'bays',
      disabled: activeTab === 'bays' && (!isOnline || suspended),
      onTrigger: () => {
        if (activeTab === 'bays') {
          onQuickTicket(completPkg?.id);
        } else {
          onNavigate('bays');
        }
      },
    },
    {
      id: 'cash',
      label: 'Encaissement Espèces',
      subtitle:
        readyTickets.length > 0
          ? `Encaisser ${readyTickets[0].licensePlate} (FCFA)`
          : openCashSession
            ? 'Tiroir ouvert · Grand livre'
            : 'Ouvrir caisse station',
      icon: Banknote,
      tone: 'emerald',
      idle: 'breathe',
      badgeCount: readyTickets.length > 0 ? readyTickets.length : undefined,
      isActive: activeTab === 'cash',
      onTrigger: () => {
        if (readyTickets.length > 0) {
          onOpenCheckout(readyTickets[0]);
        } else {
          onNavigate('cash');
        }
      },
    },
    {
      id: 'washers',
      label: 'Équipe & Pourboires',
      subtitle: `${availableWashersCount} laveur${availableWashersCount > 1 ? 's' : ''} disponible${availableWashersCount > 1 ? 's' : ''}`,
      icon: Users,
      tone: 'indigo',
      idle: 'float',
      badgeCount: availableWashersCount > 0 ? availableWashersCount : undefined,
      isActive: activeTab === 'washers',
      onTrigger: () => onNavigate('washers'),
    },
    {
      id: 'inventory',
      label: 'Stocks & Alertes',
      subtitle: !inventoryEnabled
        ? 'Module verrouillé'
        : criticalStockCount > 0
          ? `${criticalStockCount} produit${criticalStockCount > 1 ? 's' : ''} sous seuil`
          : 'Shampoing & microfibres OK',
      icon: Package,
      tone: criticalStockCount > 0 ? 'rose' : 'slate',
      idle: criticalStockCount > 0 ? 'wiggle' : 'none',
      badgeCount: inventoryEnabled && criticalStockCount > 0 ? criticalStockCount : undefined,
      isActive: activeTab === 'inventory',
      onTrigger: () => onNavigate('inventory'),
    },
    {
      id: 'receipt',
      label: 'Reçu Thermique / PDF',
      subtitle: latestPaidTicket
        ? `Imprimer ${latestPaidTicket.ticketNumber}`
        : 'Voir tickets en caisse',
      icon: Printer,
      tone: 'slate',
      idle: 'glow',
      onTrigger: () => {
        if (latestPaidTicket) {
          onOpenReceipt(buildWashReceiptData(latestPaidTicket, workspace));
        } else {
          onNavigate('cash');
        }
      },
    },
  ];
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

      {/* Mobile Vertical Power-Up Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            variants={MODAL_BACKDROP}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={onCloseMobile}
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
                  onClick={onCloseMobile}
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
                        onCloseMobile();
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
    </>
  );
};
