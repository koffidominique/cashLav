import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatInventoryQty,
  type InventoryItem,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

export type StockSeverity = 'URGENT' | 'CRITIQUE' | 'NOMINAL';

export interface EvaluatedStockAlert {
  item: InventoryItem;
  severity: StockSeverity;
  isCritical: boolean;
  isUrgent: boolean;
  isPriorityProduct: boolean;
  ratioPercent: number;
  shortageMilli: number;
}

export interface StockNotificationRecord {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  stationId: string;
  stationName: string;
  quantityMilli: number;
  minThresholdMilli: number;
  unit: string;
  severity: 'URGENT' | 'CRITIQUE';
  isPriorityProduct: boolean;
  triggeredAt: string;
  acknowledged: boolean;
}

const LOG_STORAGE_KEY = 'ivoirewash_stock_alerts_log_v1';
const SOUND_PREF_KEY = 'ivoirewash_stock_sound_alerts_v1';
const PRIORITY_SKUS = new Set(['SHAMPOO', 'MICRO']);
const PRIORITY_NAME_RE = /shampoo|microf/i;

export function evaluateInventoryItem(item: InventoryItem): EvaluatedStockAlert {
  const isCritical = item.quantityMilli <= item.minThresholdMilli;
  const urgentLimit = Math.max(0, Math.round(item.minThresholdMilli * 0.6));
  const isUrgent = item.quantityMilli === 0 || (item.minThresholdMilli > 0 && item.quantityMilli <= urgentLimit);
  const severity: StockSeverity = isUrgent ? 'URGENT' : isCritical ? 'CRITIQUE' : 'NOMINAL';
  const isPriorityProduct = PRIORITY_SKUS.has(item.sku) || PRIORITY_NAME_RE.test(item.name);
  const ratioPercent = Math.min(
    100,
    Math.round((item.quantityMilli / Math.max(1, item.minThresholdMilli * 3)) * 100)
  );
  const shortageMilli = Math.max(0, item.minThresholdMilli - item.quantityMilli);

  return {
    item,
    severity,
    isCritical,
    isUrgent,
    isPriorityProduct,
    ratioPercent,
    shortageMilli,
  };
}

function playAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 500);
  } catch {
    // ignore audio restrictions
  }
}

export function useStockAlerts(workspace: WorkspaceSnapshot | null) {
  const [alertHistory, setAlertHistory] = useState<StockNotificationRecord[]>(() => {
    try {
      const raw = localStorage.getItem(LOG_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StockNotificationRecord[]) : [];
    } catch {
      return [];
    }
  });
  const [activeToasts, setActiveToasts] = useState<StockNotificationRecord[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(SOUND_PREF_KEY);
    return saved ? saved === 'true' : true;
  });
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Tracks which items have already triggered an automatic notification while below threshold
  const armedStateRef = useRef<Map<string, boolean>>(new Map());

  const evaluatedItems = useMemo(() => {
    if (!workspace || !workspace.inventory || workspace.access?.redacted.includes('inventory')) return [];
    return workspace.inventory.map(evaluateInventoryItem);
  }, [workspace]);

  const criticalItems = useMemo(() => {
    return evaluatedItems
      .filter((e) => e.isCritical)
      .sort((a, b) => {
        if (a.isPriorityProduct !== b.isPriorityProduct) {
          return a.isPriorityProduct ? -1 : 1;
        }
        if (a.isUrgent !== b.isUrgent) {
          return a.isUrgent ? -1 : 1;
        }
        return a.item.quantityMilli - b.item.quantityMilli;
      });
  }, [evaluatedItems]);

  useEffect(() => {
    try {
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(alertHistory.slice(0, 30)));
    } catch {
      // ignore storage errors
    }
  }, [alertHistory]);

  useEffect(() => {
    if (!workspace || workspace.access?.redacted.includes('inventory') || !workspace.plan.entitlements.allowInventoryModule) return;

    const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
    const stationName = activeStation?.name ?? 'Station';
    const newlyTriggered: StockNotificationRecord[] = [];

    for (const ev of evaluatedItems) {
      const key = `${workspace.activeStationId}:${ev.item.id}`;
      const alreadyNotified = armedStateRef.current.get(key) === true;

      if (ev.isCritical) {
        if (!alreadyNotified) {
          armedStateRef.current.set(key, true);
          newlyTriggered.push({
            id: `stk-notif-${ev.item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            itemId: ev.item.id,
            sku: ev.item.sku,
            itemName: ev.item.name,
            stationId: workspace.activeStationId,
            stationName,
            quantityMilli: ev.item.quantityMilli,
            minThresholdMilli: ev.item.minThresholdMilli,
            unit: ev.item.unit,
            severity: ev.isUrgent ? 'URGENT' : 'CRITIQUE',
            isPriorityProduct: ev.isPriorityProduct,
            triggeredAt: new Date().toISOString(),
            acknowledged: false,
          });
        }
      } else {
        // Re-arm alert automatically once stock is replenished above threshold
        armedStateRef.current.set(key, false);
      }
    }

    if (newlyTriggered.length > 0) {
      setAlertHistory((prev) => [...newlyTriggered, ...prev].slice(0, 30));
      setActiveToasts((prev) => [...newlyTriggered, ...prev].slice(0, 3));

      if (soundEnabled) {
        playAlertChime();
      }

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        for (const notif of newlyTriggered.slice(0, 2)) {
          try {
            new Notification(`Alerte stock critique · ${notif.stationName}`, {
              body: `${notif.itemName} : ${formatInventoryQty(notif.quantityMilli, notif.unit)} restant (seuil ${formatInventoryQty(notif.minThresholdMilli, notif.unit)}).`,
              tag: `stock-alert-${notif.stationId}-${notif.itemId}`,
            });
          } catch {
            // ignore notification errors in sandboxed iframes
          }
        }
      }
    }
  }, [workspace, evaluatedItems, soundEnabled]);

  const dismissToast = useCallback((id: string) => {
    setActiveToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const acknowledgeAlert = useCallback((id: string) => {
    setAlertHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, acknowledged: true } : item))
    );
    setActiveToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const acknowledgeAll = useCallback(() => {
    setAlertHistory((prev) => prev.map((item) => ({ ...item, acknowledged: true })));
    setActiveToasts([]);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(SOUND_PREF_KEY, String(next));
      if (next) playAlertChime();
      return next;
    });
  }, []);

  const requestBrowserPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setBrowserPermission(perm);
    } catch {
      setBrowserPermission(Notification.permission);
    }
  }, []);

  const unacknowledgedCount = useMemo(
    () => alertHistory.filter((a) => !a.acknowledged).length,
    [alertHistory]
  );

  return {
    evaluatedItems,
    criticalItems,
    criticalCount: criticalItems.length,
    priorityCriticalCount: criticalItems.filter((c) => c.isPriorityProduct).length,
    activeToasts,
    alertHistory,
    unacknowledgedCount,
    soundEnabled,
    browserPermission,
    dismissToast,
    acknowledgeAlert,
    acknowledgeAll,
    toggleSound,
    requestBrowserPermission,
  };
}
