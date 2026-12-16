import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Lock,
  Minus,
  PackagePlus,
  Plus,
  Sliders,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type {
  EvaluatedStockAlert,
  StockNotificationRecord,
} from '../hooks/useStockAlerts.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  formatInventoryQty,
  type UserRole,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

type StockFilter = 'ALL' | 'CRITICAL' | 'PRIORITY';

interface InventoryViewProps {
  workspace: WorkspaceSnapshot;
  actorRole: UserRole;
  evaluatedItems: EvaluatedStockAlert[];
  criticalItems: EvaluatedStockAlert[];
  alertHistory: StockNotificationRecord[];
  soundEnabled: boolean;
  browserPermission: NotificationPermission | 'unsupported';
  onToggleSound: () => void;
  onRequestBrowserPermission: () => Promise<void>;
  onAcknowledgeAlert: (id: string) => void;
  onAcknowledgeAll: () => void;
  onRestock: (
    itemId: string,
    payload: { quantityAdded: number; recordCashExpense: boolean },
    idempotencyKey: string
  ) => Promise<void>;
  onConsume: (
    itemId: string,
    payload: { quantityUsed: number; reason?: string }
  ) => Promise<void>;
  onUpdateThreshold: (
    itemId: string,
    payload: { minThreshold: number }
  ) => Promise<void>;
  onCreateItem: (payload: {
    name: string;
    unit: string;
    quantity: number;
    minThreshold: number;
    unitCostFCFA: number;
  }) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  workspace,
  actorRole,
  evaluatedItems,
  criticalItems,
  alertHistory,
  soundEnabled,
  browserPermission,
  onToggleSound,
  onRequestBrowserPermission,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  onRestock,
  onConsume,
  onUpdateThreshold,
  onCreateItem,
  onDeleteItem,
}) => {
  const isOnline = useOnlineStatus();
  const [filter, setFilter] = useState<StockFilter>('ALL');
  const [activeAction, setActiveAction] = useState<{
    itemId: string;
    mode: 'RESTOCK' | 'CONSUME' | 'THRESHOLD';
  } | null>(null);

  const [qtyAdd, setQtyAdd] = useState<number>(10);
  const [deductCash, setDeductCash] = useState(true);
  const [qtyUsed, setQtyUsed] = useState<number>(2);
  const [consumeReason, setConsumeReason] = useState('Prélèvement atelier lavage');
  const [thresholdInput, setThresholdInput] = useState<number>(5);
  const [busy, setBusy] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('L');
  const [newQty, setNewQty] = useState<number>(0);
  const [newThreshold, setNewThreshold] = useState<number>(5);
  const [newCost, setNewCost] = useState<number>(0);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const inventoryEnabled = workspace.plan.entitlements.allowInventoryModule;
  const canEditThreshold = actorRole !== 'CASHIER';

  const visibleItems = useMemo(() => {
    if (filter === 'CRITICAL') {
      return evaluatedItems.filter((e) => e.isCritical);
    }
    if (filter === 'PRIORITY') {
      return evaluatedItems.filter((e) => e.isPriorityProduct);
    }
    return evaluatedItems;
  }, [evaluatedItems, filter]);

  const stationAlertHistory = useMemo(
    () => alertHistory.filter((a) => a.stationId === workspace.activeStationId),
    [alertHistory, workspace.activeStationId]
  );

  const priorityCriticals = criticalItems.filter((c) => c.isPriorityProduct);

  const handleRestockSubmit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!isOnline || qtyAdd <= 0) return;
    setBusy(true);
    try {
      await onRestock(
        itemId,
        { quantityAdded: qtyAdd, recordCashExpense: deductCash },
        generateIdempotencyKey(`restock-${itemId}`)
      );
      setActiveAction(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConsumeSubmit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!isOnline || qtyUsed <= 0) return;
    setBusy(true);
    try {
      await onConsume(itemId, {
        quantityUsed: qtyUsed,
        reason: consumeReason.trim() || 'Prélèvement atelier',
      });
      setActiveAction(null);
    } finally {
      setBusy(false);
    }
  };

  const handleThresholdSubmit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!isOnline || !canEditThreshold || thresholdInput < 0) return;
    setBusy(true);
    try {
      await onUpdateThreshold(itemId, { minThreshold: thresholdInput });
      setActiveAction(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !canEditThreshold || !newName.trim()) return;
    setBusy(true);
    try {
      await onCreateItem({
        name: newName.trim(),
        unit: newUnit.trim() || 'unité',
        quantity: Math.max(0, newQty),
        minThreshold: Math.max(0, newThreshold),
        unitCostFCFA: Math.max(0, Math.round(newCost)),
      });
      setNewName('');
      setNewUnit('L');
      setNewQty(0);
      setNewThreshold(5);
      setNewCost(0);
      setShowCreateForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSubmit = async (itemId: string) => {
    if (!isOnline || !canEditThreshold) return;
    setBusy(true);
    try {
      await onDeleteItem(itemId);
      setPendingDeleteId(null);
      setActiveAction(null);
    } finally {
      setBusy(false);
    }
  };

  if (!inventoryEnabled) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-amber-500 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Module Stocks verrouillé sur le plan {workspace.plan.name}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Ce droit (entitlement) est géré dynamiquement depuis le portail SuperAdmin sans modification applicative.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Notification Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Stock produits & consommables · {activeStation?.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Surveillance automatique Shampoing auto, Microfibres & consommables · Déduction par lavage encaissé
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditThreshold && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              disabled={!isOnline}
              className="min-h-[38px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ajouter un produit</span>
            </motion.button>
          )}
          {browserPermission !== 'unsupported' && (
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              onClick={onRequestBrowserPermission}
              disabled={browserPermission === 'granted' || browserPermission === 'denied'}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                browserPermission === 'granted'
                  ? 'bg-emerald-500/12 border border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
                  : browserPermission === 'denied'
                    ? 'bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-slate-400'
                    : 'bg-cyan-500/12 border border-cyan-500/35 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20'
              }`}
            >
              {browserPermission === 'granted' ? (
                <>
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Notifications navigateur actives</span>
                </>
              ) : browserPermission === 'denied' ? (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  <span>Notifications bloquées</span>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  <span>Activer notifications bureau</span>
                </>
              )}
            </motion.button>
          )}

          <motion.button
            whileTap={BUTTON_TAP}
            type="button"
            onClick={onToggleSound}
            className="min-h-[38px] px-3 rounded-xl erp-surface-sub bg-white dark:bg-[#131A26] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-cyan-500" />
                <span>Alerte sonore active</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                <span>Alerte sonore coupée</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {/* Automatic Critical Stock Alert Banner */}
      <AnimatePresence>
        {criticalItems.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.24, ease: EASE_OUT_EXPO } }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            role="alert"
            className="rounded-2xl bg-rose-500/10 border border-rose-500/40 shadow-[0_14px_32px_-12px_rgba(244,63,94,0.35)] p-4 sm:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-semibold text-rose-600 dark:text-rose-300">
                    {criticalItems.length} produit{criticalItems.length > 1 ? 's' : ''} sous seuil critique sur {activeStation?.name}
                    {priorityCriticals.length > 0
                      ? ` — dont ${priorityCriticals.map((p) => p.item.name).join(', ')}`
                      : ''}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Les seuils de réapprovisionnement déclenchent une alerte automatique pour éviter toute rupture en baie de lavage.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {criticalItems.map((c) => (
                <div
                  key={c.item.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white/80 dark:bg-[#101622]/90 border border-rose-500/30 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {c.item.name}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-rose-500">
                      {c.severity === 'URGENT' ? 'Rupture imminente' : 'Seuil atteint'} · Reste{' '}
                      {formatInventoryQty(c.item.quantityMilli, c.item.unit)} / Seuil{' '}
                      {formatInventoryQty(c.item.minThresholdMilli, c.item.unit)}
                    </div>
                  </div>
                  <motion.button
                    whileTap={BUTTON_TAP}
                    type="button"
                    disabled={!isOnline}
                    onClick={() => {
                      setQtyAdd(c.item.sku === 'MICRO' ? 20 : 10);
                      setActiveAction({ itemId: c.item.id, mode: 'RESTOCK' });
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    Réapprovisionner
                  </motion.button>
                </div>
              ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#101622] erp-surface-sub">
          {(
            [
              { id: 'ALL', label: `Tous (${evaluatedItems.length})` },
              { id: 'CRITICAL', label: `Alertes critiques (${criticalItems.length})` },
              { id: 'PRIORITY', label: 'Shampoing & Microfibres' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="stock-filter-tab"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#182234] border border-cyan-500/35 shadow-sm"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          {criticalItems.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-500 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Tous les stocks au-dessus du seuil critique</span>
            </span>
          ) : (
            <span className="font-mono tabular-nums text-rose-500 font-medium">
              {criticalItems.length} alerte{criticalItems.length > 1 ? 's' : ''} active{criticalItems.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Create Product Form */}
      <AnimatePresence>
        {showCreateForm && canEditThreshold && (
          <motion.form
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.24, ease: EASE_OUT_EXPO } }}
            exit={{ opacity: 0, y: -8, scale: 0.99, transition: { duration: 0.16 } }}
            onSubmit={handleCreateSubmit}
            className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Nouveau consommable</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ajoutez un produit au stock de {activeStation?.name} — le seuil déclenchera les alertes automatiques.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Nom du produit</span>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Shampooing auto"
                  required
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Unité</span>
                <input
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  placeholder="L, kg, unité…"
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Quantité initiale</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={newQty}
                  onChange={(e) => setNewQty(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Seuil d’alerte</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={newThreshold}
                  onChange={(e) => setNewThreshold(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Coût unitaire (FCFA)</span>
                <input
                  type="number"
                  min={0}
                  value={newCost}
                  onChange={(e) => setNewCost(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="min-h-[36px] px-4 rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy || !isOnline || !newName.trim()}
                className="min-h-[36px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Ajouter le produit
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Product Cards Grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun consommable ne correspond au filtre sélectionné.
        </div>
      ) : (
        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          {visibleItems.map((ev, idx) => {
            const { item, isCritical, isUrgent, isPriorityProduct, ratioPercent } = ev;
            const actionHere = activeAction?.itemId === item.id ? activeAction.mode : null;
            // Threshold sits at 33% of full 3x bar width
            const thresholdMarkerPercent = 33.3;

            return (
              <motion.div
                key={item.id}
                variants={STAGGER_ITEM}
                whileHover={CARD_HOVER_LIFT}
                className={`rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 flex flex-col justify-between space-y-4 ${
                  isUrgent
                    ? 'ring-1 ring-rose-500/60'
                    : isCritical
                      ? 'ring-1 ring-amber-500/50'
                      : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </h3>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {item.sku}
                        {isPriorityProduct ? ' · Alerte prioritaire' : ''}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                        isUrgent
                          ? 'text-rose-500'
                          : isCritical
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                      }`}
                    >
                      {isCritical && <AlertTriangle className="w-3.5 h-3.5" />}
                      <span>
                        {isUrgent ? 'Critique' : isCritical ? 'Stock bas' : 'Nominal'}
                      </span>
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between font-mono tabular-nums gap-2">
                    <span className="text-2xl font-bold text-slate-900 dark:text-white">
                      {formatInventoryQty(item.quantityMilli, item.unit)}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right">
                      Seuil : {formatInventoryQty(item.minThresholdMilli, item.unit)} ·{' '}
                      {formatFCFA(item.unitCostFCFA)}/{item.unit}
                    </span>
                  </div>

                  {/* Level Bar with Critical Threshold Marker */}
                  <div className="relative mt-3 h-2.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: ratioPercent / 100 }}
                      transition={{ duration: 0.45, delay: idx * 0.04, ease: EASE_OUT_EXPO }}
                      style={{ transformOrigin: 'left' }}
                      className={`h-full w-full rounded-full ${
                        isUrgent ? 'bg-rose-500' : isCritical ? 'bg-amber-500' : 'bg-cyan-500'
                      }`}
                    />
                    <span
                      aria-hidden="true"
                      style={{ left: `${thresholdMarkerPercent}%` }}
                      title="Seuil d’alerte critique"
                      className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60"
                    />
                  </div>
                </div>

                {/* Inline Action Forms */}
                {actionHere === 'RESTOCK' ? (
                  <form
                    onSubmit={(e) => handleRestockSubmit(e, item.id)}
                    className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5"
                  >
                    <div className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                      Réapprovisionnement ({item.unit})
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={qtyAdd}
                        onChange={(e) => setQtyAdd(Math.max(1, Math.round(Number(e.target.value))))}
                        className="flex-1 min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                      />
                      <span className="text-xs text-slate-500">{item.unit}</span>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deductCash}
                        onChange={(e) => setDeductCash(e.target.checked)}
                        className="rounded accent-cyan-500"
                      />
                      <span>Décaisser {formatFCFA(qtyAdd * item.unitCostFCFA)}</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="flex-1 min-h-[36px] rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={busy || !isOnline}
                        className="flex-1 min-h-[36px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Valider
                      </button>
                    </div>
                  </form>
                ) : actionHere === 'CONSUME' ? (
                  <form
                    onSubmit={(e) => handleConsumeSubmit(e, item.id)}
                    className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5"
                  >
                    <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      Déclarer sortie / consommation ({item.unit})
                    </div>
                    <input
                      type="number"
                      min={0.5}
                      step={item.unit === 'L' ? 0.5 : 1}
                      value={qtyUsed}
                      onChange={(e) => setQtyUsed(Math.max(0.5, Number(e.target.value)))}
                      className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={consumeReason}
                      onChange={(e) => setConsumeReason(e.target.value)}
                      placeholder="Motif (ex: usure microfibres)"
                      className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="flex-1 min-h-[36px] rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={busy || !isOnline}
                        className="flex-1 min-h-[36px] rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Déduire
                      </button>
                    </div>
                  </form>
                ) : actionHere === 'THRESHOLD' ? (
                  <form
                    onSubmit={(e) => handleThresholdSubmit(e, item.id)}
                    className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5"
                  >
                    <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Seuil d’alerte critique ({item.unit})
                    </div>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={thresholdInput}
                      onChange={(e) => setThresholdInput(Math.max(0, Number(e.target.value)))}
                      className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveAction(null)}
                        className="flex-1 min-h-[36px] rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={busy || !isOnline || !canEditThreshold}
                        className="flex-1 min-h-[36px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Fixer seuil
                      </button>
                    </div>
                  </form>
                ) : pendingDeleteId === item.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(null)}
                      className="flex-1 min-h-[40px] rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSubmit(item.id)}
                      disabled={busy || !isOnline}
                      className="flex-1 min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
                    >
                      Supprimer
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <motion.button
                      whileHover={{ scale: 1.015, y: -1 }}
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={!isOnline}
                      onClick={() => {
                        setQtyAdd(item.sku === 'MICRO' ? 20 : 10);
                        setActiveAction({ itemId: item.id, mode: 'RESTOCK' });
                      }}
                      className={`flex-1 min-h-[40px] rounded-xl disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        isCritical
                          ? 'bg-rose-600 hover:bg-rose-500 text-white'
                          : 'erp-surface-sub text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <PackagePlus className="w-3.5 h-3.5" />
                      <span>Réappro</span>
                    </motion.button>

                    <motion.button
                      whileTap={BUTTON_TAP}
                      type="button"
                      disabled={!isOnline}
                      title="Déclarer une sortie ou consommation"
                      aria-label="Déclarer une sortie"
                      onClick={() => {
                        setQtyUsed(item.sku === 'MICRO' ? 5 : 2);
                        setActiveAction({ itemId: item.id, mode: 'CONSUME' });
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-amber-500 disabled:opacity-45 cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </motion.button>

                    {canEditThreshold && (
                      <motion.button
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={!isOnline}
                        title="Régler le seuil d’alerte critique"
                        aria-label="Régler le seuil critique"
                        onClick={() => {
                          setThresholdInput(Math.round(item.minThresholdMilli / 1000));
                          setActiveAction({ itemId: item.id, mode: 'THRESHOLD' });
                        }}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-cyan-500 disabled:opacity-45 cursor-pointer"
                      >
                        <Sliders className="w-4 h-4" />
                      </motion.button>
                    )}
                    {canEditThreshold && (
                      <motion.button
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={!isOnline}
                        title="Supprimer l’article du stock"
                        aria-label="Supprimer l’article"
                        onClick={() => setPendingDeleteId(item.id)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl erp-surface-sub text-slate-500 hover:text-rose-500 disabled:opacity-45 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </motion.button>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {/* Automatic Notifications Journal */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Journal des notifications automatiques ({stationAlertHistory.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Historique des franchissements de seuil critique déclenchés sur {activeStation?.name}
            </p>
          </div>
          {stationAlertHistory.some((a) => !a.acknowledged) && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="min-h-[34px] px-3 rounded-xl erp-surface-sub text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Tout acquitter</span>
            </button>
          )}
        </div>

        {stationAlertHistory.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucune notification stock déclenchée sur cette station pour le moment.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {stationAlertHistory.slice(0, 10).map((alert) => (
              <div
                key={alert.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        alert.severity === 'URGENT' ? 'text-rose-500' : 'text-amber-500'
                      }`}
                    >
                      {alert.severity === 'URGENT' ? 'Critique urgent' : 'Seuil atteint'}
                    </span>
                    <span aria-hidden="true" className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {alert.itemName}
                    </span>
                    {alert.acknowledged && (
                      <>
                        <span aria-hidden="true" className="text-slate-400">·</span>
                        <span className="text-emerald-500">Acquittée</span>
                      </>
                    )}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                    {new Date(alert.triggeredAt).toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · Reste {formatInventoryQty(alert.quantityMilli, alert.unit)} (seuil{' '}
                    {formatInventoryQty(alert.minThresholdMilli, alert.unit)})
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-500 cursor-pointer"
                    >
                      Acquitter
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() => {
                      setQtyAdd(alert.sku === 'MICRO' ? 20 : 10);
                      setActiveAction({ itemId: alert.itemId, mode: 'RESTOCK' });
                    }}
                    className="min-h-[32px] px-2.5 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 disabled:opacity-45 cursor-pointer"
                  >
                    Réappro
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
