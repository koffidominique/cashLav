import React, { Suspense, lazy } from 'react';
import { MobilePlanningView } from '../../MobilePlanningView.tsx';
import type { NavTab } from '../navigation/navItems.ts';
import {
  consumeInventoryItem,
  createInventoryItem,
  createStationBay,
  createStaffLeave,
  createSubscriptionRenewalRequest,
  createSubscriptionRequest,
  createSubscriptionUpgradeRequest,
  createWasher,
  deleteInventoryItem,
  generateWeeklyRotation,
  recordWasherPayouts,
  restockInventoryItem,
  reviewStaffLeave,
  sendSmsNotification,
  updateCompanyStationSettings,
  updateInventoryThreshold,
  updateSmsGatewayConfig,
  updateStationBayConfig,
  updateTariffsSettings,
  updateWasherRole,
  updateWasherStatus,
  upsertWeeklyShift,
  type SessionContext,
} from '../../../lib/api.ts';
import type { AnalyticsOverview, SmsMessageLog, WorkspaceSnapshot } from '../../../types/erp.ts';
import type { useStockAlerts } from '../../../hooks/useStockAlerts.ts';
import type { useOfflineCashQueue } from '../../../hooks/useOfflineCashQueue.ts';

const ClientsTariffsView = lazy(() => import('../../ClientsTariffsView.tsx').then(m => ({ default: m.ClientsTariffsView })));
const InventoryView = lazy(() => import('../../InventoryView.tsx').then(m => ({ default: m.InventoryView })));
const PlanningView = lazy(() => import('../../PlanningView.tsx').then(m => ({ default: m.PlanningView })));
const SettingsView = lazy(() => import('../../SettingsView.tsx').then(m => ({ default: m.SettingsView })));
const WashersView = lazy(() => import('../../WashersView.tsx').then(m => ({ default: m.WashersView })));

const SuspenseFallback = <div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />;

interface Props {
  activeTab: NavTab;
  isMobile: boolean;
  isDark: boolean;
  onToggleDark: () => void;
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  sessionCtx: SessionContext;
  stockAlerts: ReturnType<typeof useStockAlerts>;
  offlineQueue: ReturnType<typeof useOfflineCashQueue>;
  runMutation: (fn: () => Promise<WorkspaceSnapshot>) => Promise<void>;
  sendSms: (payload: Parameters<typeof sendSmsNotification>[1]) => Promise<SmsMessageLog>;
}

export function WorkspaceSecondaryTabs({
  activeTab, isMobile, isDark, onToggleDark, workspace, analytics,
  sessionCtx, stockAlerts, offlineQueue, runMutation, sendSms,
}: Props) {
  return (
    <>
      {activeTab === 'washers' && (
        <Suspense fallback={SuspenseFallback}>
          <WashersView
            workspace={workspace} analytics={analytics}
            onCreateWasher={(payload) => runMutation(() => createWasher(sessionCtx, payload))}
            onUpdateStatus={(id, status) => runMutation(() => updateWasherStatus(sessionCtx, id, status))}
            onRecordPayouts={(payload, key) => runMutation(() => recordWasherPayouts(sessionCtx, payload, key))}
          />
        </Suspense>
      )}
      {activeTab === 'planning' && isMobile && <MobilePlanningView workspace={workspace} actorRole={sessionCtx.actorRole} />}
      {activeTab === 'planning' && !isMobile && (
        <Suspense fallback={SuspenseFallback}>
          <PlanningView
            workspace={workspace} actorRole={sessionCtx.actorRole}
            onUpsertShift={(payload) => runMutation(() => upsertWeeklyShift(sessionCtx, payload))}
            onGenerateRotation={(payload) => runMutation(() => generateWeeklyRotation(sessionCtx, payload))}
            onCreateLeave={(payload) => runMutation(() => createStaffLeave(sessionCtx, payload))}
            onReviewLeave={(id, status) => runMutation(() => reviewStaffLeave(sessionCtx, id, status))}
            onUpdateWasherRole={(id, payload) => runMutation(() => updateWasherRole(sessionCtx, id, payload))}
          />
        </Suspense>
      )}
      {activeTab === 'inventory' && (
        <Suspense fallback={SuspenseFallback}>
          <InventoryView
            workspace={workspace} actorRole={sessionCtx.actorRole}
            evaluatedItems={stockAlerts.evaluatedItems} criticalItems={stockAlerts.criticalItems}
            alertHistory={stockAlerts.alertHistory} soundEnabled={stockAlerts.soundEnabled}
            browserPermission={stockAlerts.browserPermission} onToggleSound={stockAlerts.toggleSound}
            onRequestBrowserPermission={stockAlerts.requestBrowserPermission}
            onAcknowledgeAlert={stockAlerts.acknowledgeAlert} onAcknowledgeAll={stockAlerts.acknowledgeAll}
            onRestock={(id, payload, key) => runMutation(() => restockInventoryItem(sessionCtx, id, payload, key))}
            onConsume={(id, payload) => runMutation(() => consumeInventoryItem(sessionCtx, id, payload))}
            onUpdateThreshold={(id, payload) => runMutation(() => updateInventoryThreshold(sessionCtx, id, payload))}
            onCreateItem={(payload) => runMutation(() => createInventoryItem(sessionCtx, payload))}
            onDeleteItem={(id) => runMutation(() => deleteInventoryItem(sessionCtx, id))}
          />
        </Suspense>
      )}
      {activeTab === 'clients' && (
        <Suspense fallback={SuspenseFallback}>
          <ClientsTariffsView workspace={workspace} sessionCtx={sessionCtx} />
        </Suspense>
      )}
      {activeTab === 'settings' && (
        <Suspense fallback={SuspenseFallback}>
          <SettingsView
            workspace={workspace} actorRole={sessionCtx.actorRole} isDark={isDark} onToggleDark={onToggleDark}
            offlinePendingCount={offlineQueue.pendingCount} offlineConflictCount={offlineQueue.conflictCount}
            offlineSyncedCount={offlineQueue.syncedCount} offlineSyncing={offlineQueue.syncing}
            onSyncOfflineQueue={offlineQueue.syncNow} onClearSyncedOfflineQueue={offlineQueue.clearSynced}
            onSaveCompanyStation={(payload) => runMutation(() => updateCompanyStationSettings(sessionCtx, payload))}
            onCreateBay={(payload) => runMutation(() => createStationBay(sessionCtx, payload))}
            onUpdateBayConfig={(bayId, payload) => runMutation(() => updateStationBayConfig(sessionCtx, bayId, payload))}
            onSaveTariffs={(payload) => runMutation(() => updateTariffsSettings(sessionCtx, payload))}
            onSaveSmsConfig={(payload) => runMutation(() => updateSmsGatewayConfig(sessionCtx, payload))}
            onSendSms={sendSms} sessionCtx={sessionCtx}
            onSubmitSubscriptionRequest={(action, payload) =>
              (action === 'new'
                ? createSubscriptionRequest(sessionCtx, payload)
                : action === 'renew'
                  ? createSubscriptionRenewalRequest(sessionCtx, payload)
                  : createSubscriptionUpgradeRequest(sessionCtx, payload)
              ).then(() => undefined)
            }
          />
        </Suspense>
      )}
    </>
  );
}
