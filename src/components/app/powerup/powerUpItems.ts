import type React from 'react';
import {
  Banknote,
  CarFront,
  Droplets,
  Package,
  Printer,
  Users,
} from 'lucide-react';
import { buildWashReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import type { IconIdleMode } from '../../../lib/motion.ts';
import type { WashTicket, WorkspaceSnapshot } from '../../../types/erp.ts';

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

export const TONE_ICON_STYLES: Record<PowerUpActionItem['tone'], string> = {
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

export const TONE_BADGE_STYLES: Record<PowerUpActionItem['tone'], string> = {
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
