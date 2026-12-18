import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  Menu,
  ShieldCheck,
} from 'lucide-react';
import { BaysQueueView } from './components/BaysQueueView.tsx';
import { lazy, Suspense } from 'react';
// Code splitting : les vues lourdes (recharts, jspdf/html2canvas, tableaux admin)
// sont chargées à la demande pour alléger le bundle principal (PWA mobile 3G).
const ClientsTariffsView = lazy(() => import('./components/ClientsTariffsView.tsx').then(m => ({ default: m.ClientsTariffsView })));
const DashboardView = lazy(() => import('./components/DashboardView.tsx').then(m => ({ default: m.DashboardView })));
const InventoryView = lazy(() => import('./components/InventoryView.tsx').then(m => ({ default: m.InventoryView })));
const PlanningView = lazy(() => import('./components/PlanningView.tsx').then(m => ({ default: m.PlanningView })));
const SettingsView = lazy(() => import('./components/SettingsView.tsx').then(m => ({ default: m.SettingsView })));
const SuperAdminView = lazy(() => import('./components/SuperAdminView.tsx').then(m => ({ default: m.SuperAdminView })));
const WashersView = lazy(() => import('./components/WashersView.tsx').then(m => ({ default: m.WashersView })));
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { MobileDashboardView } from './components/MobileDashboardView.tsx';
import { MobilePlanningView } from './components/MobilePlanningView.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { LoginView } from './components/LoginView.tsx';
import { NewStationModal } from './components/app/NewStationModal.tsx';
import { AdminSpace } from './components/app/AdminSpace.tsx';
import { MobileMenu } from './components/app/navigation/MobileMenu.tsx';
import { DesktopSidebar } from './components/app/navigation/DesktopSidebar.tsx';
import { AppHeader } from './components/app/navigation/AppHeader.tsx';
import { useAppDisplay } from './components/app/hooks/useAppDisplay.ts';
import { useNewStation } from './components/app/stations/useNewStation.ts';
import { createWorkspaceMutation } from './components/app/workspace/createWorkspaceMutation.ts';
import { WorkspaceNotices } from './components/app/feedback/WorkspaceNotices.tsx';
import { WorkspaceLoading, WorkspaceLoadError } from './components/app/feedback/WorkspaceLoadState.tsx';
import { NAV_ITEMS } from './components/app/navigation/navItems.ts';
import { BusinessModals } from './components/app/modals/BusinessModals.tsx';
import { CashWorkspace } from './components/app/cash/CashWorkspace.tsx';
import { StockAlertToasts } from './components/app/StockAlertToasts.tsx';
import { SkeletonCard } from './components/SkeletonLoader.tsx';
import { VerticalPowerUpDock } from './components/VerticalPowerUpDock.tsx';
import type { ReceiptDocumentData } from './lib/receiptExport.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { useOfflineCashQueue } from './hooks/useOfflineCashQueue.ts';
import { useAnalyticsEvents } from './hooks/useAnalyticsEvents.ts';
import { enqueueOfflineCashPayment } from './lib/offlineCashQueue.ts';
import { logout } from './lib/auth.ts';
import { useAuthStore } from './stores/useAuthStore.ts';
import {
  addCashExpense,
  closeCashRegister,
  consumeInventoryItem,
  createInventoryItem,
  createOrder,
  createStationBay,
  createStaffLeave,
  createSubscriptionRenewalRequest,
  createSubscriptionRequest,
  createSubscriptionUpgradeRequest,
  createWasher,
  deleteInventoryItem,
  fetchAnalyticsOverview,
  fetchWorkspace,
  generateWeeklyRotation,
  getCachedWorkspace,
  isWorkspaceSnapshot,
  openCashRegister,
  recordCashPayment,
  recordCompensatingRefund,
  recordWasherPayouts,
  restockInventoryItem,
  reviewStaffLeave,
  sendSmsNotification,
  updateBayStatus,
  updateCompanyStationSettings,
  updateInventoryThreshold,
  updateOrderStatus,
  updateSmsGatewayConfig,
  updateStationBayConfig,
  updateTariffsSettings,
  updateWasherRole,
  updateWasherStatus,
  upsertWeeklyShift,
  type SessionContext,
} from './lib/api.ts';
import {
  MODAL_PANEL,
  PAGE_VARIANTS,
} from './lib/motion.ts';
import {
  type AnalyticsOverview,
  type SmsMessageLog,
  type UserRole,
  type WashTicket,
  type WorkspaceSnapshot,
} from './types/erp.ts';


export default function App() {
  const isOnline = useOnlineStatus();
  const {
    sessionCtx, setSessionCtx, workspace, setWorkspace, workspaceLoading, setWorkspaceLoading,
    workspaceLoadError, setWorkspaceLoadError, analytics, setAnalytics, stockAlerts, period, setPeriod,
    scope, setScope, activeTab, setActiveTab, errorMsg, setErrorMsg, authConfigured,
    authEmailActionsReady, authSignupReady, authConfigError, authReady, authSession,
    setAuthSession, applyAuthSession, refreshData, space, setSpace,
  } = useAuthStore();
  const [smsNotice, setSmsNotice] = useState<{ failed: boolean; message: string } | null>(null);

  const [showNewTicket, setShowNewTicket] = useState(false);
  const [defaultBayId, setDefaultBayId] = useState<string | undefined>(undefined);
  const [defaultPackageId, setDefaultPackageId] = useState<string | undefined>(undefined);
  const [checkoutTicket, setCheckoutTicket] = useState<WashTicket | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptDocumentData | null>(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobilePowerUp, setShowMobilePowerUp] = useState(false);
  const [showMobileNewTicketFlow, setShowMobileNewTicketFlow] = useState(false);
  const { isMobile, isDark, setIsDark, tabDirection } = useAppDisplay(activeTab);

  const location = useLocation();
  const navigate = useNavigate();

  // Keep the admin login URL available before authentication; the console itself
  // is only mounted for an authenticated SUPERADMIN.
  useEffect(() => {
    if (!authReady || !authSession) return;
    const isConsole = location.pathname === '/admin' || location.pathname === '/console';
    if (isConsole && sessionCtx.actorRole !== 'SUPERADMIN') {
      setSpace('app');
      setActiveTab('dashboard');
      navigate('/', { replace: true });
    } else if (isConsole && sessionCtx.actorRole === 'SUPERADMIN') {
      setSpace('admin');
      setActiveTab('superadmin');
      if (location.pathname === '/admin') navigate('/console', { replace: true });
    }
  }, [authReady, authSession, sessionCtx.actorRole, location.pathname, navigate, setSpace, setActiveTab]);

  // Temps réel SSE : chaque événement métier du tenant déclenche un
  // rafraîchissement immédiat, en complément du polling 30 s de secours.
  useAnalyticsEvents(
    authSession ? sessionCtx : null,
    Boolean(authReady && sessionCtx.tenantId),
    useCallback(() => {
      void refreshData(sessionCtx, scope, period);
    }, [sessionCtx, scope, period, refreshData])
  );

  const offlineQueue = useOfflineCashQueue(
    authSession ? sessionCtx : undefined,
    useCallback(
      (ws: WorkspaceSnapshot) => {
        if (!isWorkspaceSnapshot(ws)) {
          setErrorMsg('Les données synchronisées sont incomplètes. Actualisez l’espace avant de continuer.');
          return;
        }
        setWorkspace(ws);
        fetchAnalyticsOverview(
          sessionCtx,
          scope === 'ALL' ? 'ALL' : ws.activeStationId,
          period
        )
          .then(setAnalytics)
          .catch(() => { });
      },
      [sessionCtx, scope, period]
    )
  );

  const runMutation = createWorkspaceMutation({ sessionCtx, scope, period, setWorkspace, setAnalytics, setErrorMsg });

  const showSmsFeedback = (log?: SmsMessageLog | null) => {
    if (!log) return;
    setSmsNotice({
      failed: log.status === 'FAILED',
      message: log.status === 'DELIVERED'
        ? `SMS simulé envoyé à ${log.recipientPhone} (${log.carrierLabel}).`
        : `SMS simulé non livré à ${log.recipientPhone} : ${log.errorReason || log.deliveryReceiptCode}.`,
    });
  };

  const sendSms = async (payload: Parameters<typeof sendSmsNotification>[1]): Promise<SmsMessageLog> => {
    let log: SmsMessageLog | undefined;
    await runMutation(async () => {
      const result = await sendSmsNotification(sessionCtx, payload);
      log = result.smsLog;
      return result.workspace;
    });
    if (!log) throw new Error('Aucune confirmation de la passerelle SMS.');
    showSmsFeedback(log);
    return log;
  };

  const handleTenantSwitch = (tenantId: string, preferredStationId?: string) => {
    const nextStation = preferredStationId || '';
    const cachedWorkspace = getCachedWorkspace(tenantId, nextStation);
    setSessionCtx((prev) => ({ ...prev, tenantId, stationId: nextStation }));
    setWorkspace(cachedWorkspace);
    setWorkspaceLoading(!cachedWorkspace);
    setWorkspaceLoadError('');
    setErrorMsg('');
    setAnalytics(null);
    setScope('ALL');
  };

  const handleStationSwitch = (stationId: string) => {
    const cachedWorkspace = getCachedWorkspace(sessionCtx.tenantId, stationId);
    setSessionCtx((prev) => ({ ...prev, stationId }));
    setWorkspace(cachedWorkspace);
    setWorkspaceLoading(!cachedWorkspace);
    setWorkspaceLoadError('');
    setErrorMsg('');
    setAnalytics(null);
  };

  const { showNewStationModal, setShowNewStationModal, newStationName, setNewStationName,
    newStationCommune, setNewStationCommune, handleCreateStation } = useNewStation(sessionCtx, runMutation);

  const openNewTicket = (bayId?: string, packageId?: string) => {
    setDefaultBayId(bayId);
    setDefaultPackageId(packageId);
    setShowNewTicket(true);
  };

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => item.id !== 'superadmin' || sessionCtx.actorRole === 'SUPERADMIN'
  );

  if (!authReady) return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] text-sm text-slate-500">Chargement sécurisé…</div>;
  if (!authSession) return <LoginView configured={authConfigured} emailActionsReady={authEmailActionsReady} signupReady={authSignupReady} configError={authConfigError} onLogin={applyAuthSession} space={location.pathname === '/console' || location.pathname === '/admin' ? 'admin' : space} />;

  const isAdminSpace = space === 'admin' && sessionCtx.actorRole === 'SUPERADMIN';

  if (isAdminSpace) {
    return <AdminSpace sessionCtx={sessionCtx} isDark={isDark} isSuspended={workspace?.tenant?.status === 'SUSPENDED'}
      onLogout={async () => { await logout(); setAuthSession(null); setWorkspace(null); setSpace(null); }}
      onToggleDark={() => setIsDark(!isDark)}
      onInspectTenant={(tenantId, stationId) => {
        handleTenantSwitch(tenantId, stationId);
        setSpace('app');
        setActiveTab('dashboard');
      }}
      onPlansChanged={() => refreshData(sessionCtx, scope, period)} />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
        <DesktopSidebar workspace={workspace} sessionCtx={sessionCtx} visibleNavItems={visibleNavItems}
          activeTab={activeTab} criticalStockCount={stockAlerts.criticalCount} isOnline={isOnline} isDark={isDark}
          onNewStation={() => setShowNewStationModal(true)} onStationSwitch={handleStationSwitch}
          onNavigate={setActiveTab} onLogout={async () => { await logout(); setAuthSession(null); setWorkspace(null); }}
          onToggleDark={() => setIsDark(!isDark)} />

        {/* Main Content Frame */}
        <div className="flex-1 lg:pl-68 flex flex-col min-w-0 pb-20 lg:pb-8 pb-mobile-nav-safe">
          <AppHeader workspace={workspace} activeTab={activeTab} isOnline={isOnline}
            onOpenPowerUp={() => setShowMobilePowerUp(true)} onNewTicket={() => openNewTicket(undefined)} />

          <main
            className={`flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-[1440px] w-full mx-auto ${workspace && activeTab !== 'superadmin' ? 'md:pr-22 lg:pr-24' : ''
              }`}
          >
            <WorkspaceNotices showSuspended={workspace?.tenant?.status === 'SUSPENDED' && activeTab !== 'superadmin'}
              errorMsg={errorMsg} smsNotice={smsNotice} onCloseError={() => setErrorMsg('')}
              onCloseSms={() => setSmsNotice(null)} />

            <AnimatePresence mode="wait">
              {activeTab === 'superadmin' && sessionCtx.actorRole === 'SUPERADMIN' ? (
                <motion.div
                  key="superadmin"
                  variants={PAGE_VARIANTS}
                  custom={tabDirection}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}>
                    <SuperAdminView
                      sessionCtx={sessionCtx}
                      onInspectTenant={(tenantId, stationId) => {
                        handleTenantSwitch(tenantId, stationId);
                        setActiveTab('dashboard');
                      }}
                      onPlansChanged={() => refreshData(sessionCtx, scope, period)}
                    />
                  </Suspense>
                </motion.div>
              ) : !workspace ? (
                workspaceLoading ? (
                  <WorkspaceLoading key="loading" tabDirection={tabDirection} />
                ) : (
                  <WorkspaceLoadError key="workspace-load-error" tabDirection={tabDirection}
                    workspaceLoadError={workspaceLoadError} onRetry={() => {
                      setWorkspaceLoading(true);
                      setWorkspaceLoadError('');
                      void refreshData(sessionCtx, scope, period);
                    }} />
                )
              ) : (
                <motion.div
                  key={`${activeTab}-${workspace.activeStationId}`}
                  variants={PAGE_VARIANTS}
                  custom={tabDirection}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  {activeTab === 'dashboard' && isMobile && (
                    <MobileDashboardView
                      workspace={workspace}
                      analytics={analytics}
                      queuedTicketIds={offlineQueue.queuedTicketIds}
                      onOpenNewTicket={() => setShowMobileNewTicketFlow(true)}
                      onOpenCheckout={(ticketId) => {
                        const t = workspace.tickets.find((tk) => tk.id === ticketId);
                        if (t) setCheckoutTicket(t);
                      }}
                      onNavigateCash={() => setActiveTab('cash')}
                      onNavigateBays={() => setActiveTab('bays')}
                    />
                  )}
                  {activeTab === 'dashboard' && !isMobile && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><DashboardView
                      workspace={workspace}
                      analytics={analytics}
                      queuedTicketIds={offlineQueue.queuedTicketIds}
                      period={period}
                      onPeriodChange={setPeriod}
                      scope={scope}
                      onScopeChange={setScope}
                      onSelectStation={handleStationSwitch}
                      onOpenNewTicket={() => openNewTicket(undefined)}
                      onOpenCheckout={(t) => setCheckoutTicket(t)}
                      onNavigate={(tab) => setActiveTab(tab)}
                    /></Suspense>
                  )}
                  {activeTab === 'bays' && (
                    <BaysQueueView
                      workspace={workspace}
                      queuedTicketIds={offlineQueue.queuedTicketIds}
                      onNewTicketInBay={(bayId) => openNewTicket(bayId)}
                      onTransitionStatus={(id, payload) =>
                        runMutation(async () => {
                          const result = await updateOrderStatus(sessionCtx, id, payload);
                          if (result.smsLog && (payload.status === 'FINITION' || (payload.status === 'PRET_A_ENCAISSER' && !workspace?.smsLogs?.some(log => log.ticketId === id && log.triggerType === 'AUTO_VEHICLE_READY')))) showSmsFeedback(result.smsLog);
                          return result.workspace;
                        })
                      }
                      onSendSms={(ticketId) => sendSms({ ticketId, triggerType: 'MANUAL_RESEND' }).then(() => undefined)}
                      onToggleBayMaintenance={(bayId, status) =>
                        runMutation(() => updateBayStatus(sessionCtx, bayId, status))
                      }
                      onOpenCheckout={(t) => setCheckoutTicket(t)}
                      onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
                    />
                  )}
                  {activeTab === 'cash' && (
                    <CashWorkspace isMobile={isMobile} workspace={workspace} sessionCtx={sessionCtx}
                      actorRole={sessionCtx.actorRole} queuedTicketIds={offlineQueue.queuedTicketIds}
                      onOpenRegister={(amount, key) => runMutation(() => openCashRegister(sessionCtx, amount, key))}
                      onAddExpense={(payload, key) => runMutation(() => addCashExpense(sessionCtx, payload, key))}
                      onRefund={(payload, key) => runMutation(() => recordCompensatingRefund(sessionCtx, payload, key))}
                      onCloseRegister={(payload, key) => runMutation(() => closeCashRegister(sessionCtx, payload, key))}
                      onOpenCheckout={(ticket) => setCheckoutTicket(ticket)}
                      onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
                      onOpenNewTicket={() => openNewTicket()} />
                  )}
                  {activeTab === 'washers' && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><WashersView
                      workspace={workspace}
                      analytics={analytics}
                      onCreateWasher={(payload) =>
                        runMutation(() => createWasher(sessionCtx, payload))
                      }
                      onUpdateStatus={(id, status) =>
                        runMutation(() => updateWasherStatus(sessionCtx, id, status))
                      }
                      onRecordPayouts={(payload, key) =>
                        runMutation(() => recordWasherPayouts(sessionCtx, payload, key))
                      }
                    /></Suspense>
                  )}
                  {activeTab === 'planning' && isMobile && (
                    <MobilePlanningView
                      workspace={workspace}
                      actorRole={sessionCtx.actorRole}
                    />
                  )}
                  {activeTab === 'planning' && !isMobile && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}>
                      <PlanningView
                        workspace={workspace}
                        actorRole={sessionCtx.actorRole}
                        onUpsertShift={(payload) => runMutation(() => upsertWeeklyShift(sessionCtx, payload))}
                        onGenerateRotation={(payload) => runMutation(() => generateWeeklyRotation(sessionCtx, payload))}
                        onCreateLeave={(payload) => runMutation(() => createStaffLeave(sessionCtx, payload))}
                        onReviewLeave={(id, status) => runMutation(() => reviewStaffLeave(sessionCtx, id, status))}
                        onUpdateWasherRole={(id, payload) => runMutation(() => updateWasherRole(sessionCtx, id, payload))}
                      /></Suspense>
                  )}
                  {activeTab === 'inventory' && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><InventoryView
                      workspace={workspace}
                      actorRole={sessionCtx.actorRole}
                      evaluatedItems={stockAlerts.evaluatedItems}
                      criticalItems={stockAlerts.criticalItems}
                      alertHistory={stockAlerts.alertHistory}
                      soundEnabled={stockAlerts.soundEnabled}
                      browserPermission={stockAlerts.browserPermission}
                      onToggleSound={stockAlerts.toggleSound}
                      onRequestBrowserPermission={stockAlerts.requestBrowserPermission}
                      onAcknowledgeAlert={stockAlerts.acknowledgeAlert}
                      onAcknowledgeAll={stockAlerts.acknowledgeAll}
                      onRestock={(id, payload, key) =>
                        runMutation(() => restockInventoryItem(sessionCtx, id, payload, key))
                      }
                      onConsume={(id, payload) =>
                        runMutation(() => consumeInventoryItem(sessionCtx, id, payload))
                      }
                      onUpdateThreshold={(id, payload) =>
                        runMutation(() => updateInventoryThreshold(sessionCtx, id, payload))
                      }
                      onCreateItem={(payload) =>
                        runMutation(() => createInventoryItem(sessionCtx, payload))
                      }
                      onDeleteItem={(id) =>
                        runMutation(() => deleteInventoryItem(sessionCtx, id))
                      }
                    /></Suspense>
                  )}
                  {activeTab === 'clients' && <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><ClientsTariffsView workspace={workspace} sessionCtx={sessionCtx} /></Suspense>}
                  {activeTab === 'settings' && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><SettingsView
                      workspace={workspace}
                      actorRole={sessionCtx.actorRole}
                      isDark={isDark}
                      onToggleDark={() => setIsDark(!isDark)}
                      offlinePendingCount={offlineQueue.pendingCount}
                      offlineConflictCount={offlineQueue.conflictCount}
                      offlineSyncedCount={offlineQueue.syncedCount}
                      offlineSyncing={offlineQueue.syncing}
                      onSyncOfflineQueue={offlineQueue.syncNow}
                      onClearSyncedOfflineQueue={offlineQueue.clearSynced}
                      onSaveCompanyStation={(payload) =>
                        runMutation(() => updateCompanyStationSettings(sessionCtx, payload))
                      }
                      onCreateBay={(payload) =>
                        runMutation(() => createStationBay(sessionCtx, payload))
                      }
                      onUpdateBayConfig={(bayId, payload) =>
                        runMutation(() => updateStationBayConfig(sessionCtx, bayId, payload))
                      }
                      onSaveTariffs={(payload) =>
                        runMutation(() => updateTariffsSettings(sessionCtx, payload))
                      }
                      onSaveSmsConfig={(payload) => runMutation(() => updateSmsGatewayConfig(sessionCtx, payload))}
                      onSendSms={sendSms}
                      sessionCtx={sessionCtx}
                      onSubmitSubscriptionRequest={(action, payload) =>
                        (action === 'new'
                          ? createSubscriptionRequest(sessionCtx, payload)
                          : action === 'renew'
                            ? createSubscriptionRenewalRequest(sessionCtx, payload)
                            : createSubscriptionUpgradeRequest(sessionCtx, payload)
                        ).then(() => undefined)
                      }
                    /></Suspense>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Bottom Tab Bar (Mobile First) */}
        {isMobile && (
          <MobileBottomNav
            activeTab={activeTab as 'dashboard' | 'bays' | 'new-ticket' | 'cash' | 'menu'}
            onTabChange={(tab) => {
              if (tab === 'new-ticket') {
                setShowMobileNewTicketFlow(true);
              } else if (tab === 'menu') {
                setShowMobileMenu(true);
              } else {
                setActiveTab(tab);
              }
            }}
            criticalStockCount={stockAlerts.criticalCount}
            onMenuOpen={() => setShowMobileMenu(true)}
          />
        )}

        <MobileMenu open={showMobileMenu} workspace={workspace} stationId={sessionCtx.stationId}
          visibleNavItems={visibleNavItems} activeTab={activeTab} criticalStockCount={stockAlerts.criticalCount}
          isDark={isDark} onClose={() => setShowMobileMenu(false)} onStationSwitch={handleStationSwitch}
          onNavigate={setActiveTab} onLogout={async () => { await logout(); setAuthSession(null); setWorkspace(null); }}
          onToggleDark={() => setIsDark(!isDark)} />

        <NewStationModal showNewStationModal={showNewStationModal} workspace={workspace}
          newStationName={newStationName} newStationCommune={newStationCommune} isOnline={isOnline}
          onClose={() => setShowNewStationModal(false)} onNameChange={setNewStationName}
          onCommuneChange={setNewStationCommune} handleCreateStation={handleCreateStation} />

        <BusinessModals workspace={workspace} isMobile={isMobile} showNewTicket={showNewTicket}
          showMobileNewTicketFlow={showMobileNewTicketFlow} defaultBayId={defaultBayId}
          defaultPackageId={defaultPackageId} checkoutTicket={checkoutTicket} receiptData={receiptData}
          queuedTicketIds={offlineQueue.queuedTicketIds} onCloseTicket={() => setShowNewTicket(false)}
          onCloseMobileTicket={() => setShowMobileNewTicketFlow(false)} onCloseCheckout={() => setCheckoutTicket(null)}
          onCloseReceipt={() => setReceiptData(null)} onOpenReceipt={setReceiptData}
          onSubmitOrder={(payload, key) => runMutation(() => createOrder(sessionCtx, payload, key))}
          onConfirmCash={(id, amount, key) => runMutation(() => recordCashPayment(sessionCtx, { ticketId: id, cashReceivedFCFA: amount }, key))}
          onQueueOfflineCash={async (ticket, amount, key) => {
            await enqueueOfflineCashPayment({ ctx: sessionCtx, ticket, cashReceivedFCFA: amount, idempotencyKey: key });
          }} />

        {workspace && activeTab !== 'superadmin' && (
          <VerticalPowerUpDock
            workspace={workspace}
            activeTab={activeTab}
            criticalStockCount={stockAlerts.criticalCount}
            isOnline={isOnline}
            mobileOpen={showMobilePowerUp}
            onCloseMobile={() => setShowMobilePowerUp(false)}
            onQuickTicket={(packageId) => openNewTicket(undefined, packageId)}
            onOpenCheckout={(ticket) => setCheckoutTicket(ticket)}
            onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}

        <StockAlertToasts stockAlerts={stockAlerts} onOpenInventory={() => setActiveTab('inventory')} />

        <OfflineIndicator
          items={offlineQueue.items}
          pendingCount={offlineQueue.pendingCount}
          conflictCount={offlineQueue.conflictCount}
          syncedCount={offlineQueue.syncedCount}
          syncing={offlineQueue.syncing}
          onSyncNow={offlineQueue.syncNow}
          onRetryItem={offlineQueue.retryItem}
          onRemoveItem={offlineQueue.removeItem}
          onClearSynced={offlineQueue.clearSynced}
        />
      </div>
    </MotionConfig>
  );
}