import React, { Suspense, lazy } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { LoginView } from './components/LoginView.tsx';
import { NewStationModal } from './components/app/NewStationModal.tsx';
import { AdminSpace } from './components/app/AdminSpace.tsx';
import { MobileMenu } from './components/app/navigation/MobileMenu.tsx';
import { DesktopSidebar } from './components/app/navigation/DesktopSidebar.tsx';
import { AppHeader } from './components/app/navigation/AppHeader.tsx';
import { WorkspaceNotices } from './components/app/feedback/WorkspaceNotices.tsx';
import { WorkspaceLoading, WorkspaceLoadError } from './components/app/feedback/WorkspaceLoadState.tsx';
import { NAV_ITEMS } from './components/app/navigation/navItems.ts';
import { BusinessModals } from './components/app/modals/BusinessModals.tsx';
import { StockAlertToasts } from './components/app/StockAlertToasts.tsx';
import { VerticalPowerUpDock } from './components/VerticalPowerUpDock.tsx';
import { WorkspaceTabsContent } from './components/app/workspace/WorkspaceTabsContent.tsx';
import { useAppController } from './components/app/hooks/useAppController.ts';
import { enqueueOfflineCashPayment } from './lib/offlineCashQueue.ts';
import { createOrder, recordCashPayment } from './lib/api.ts';
import { PAGE_VARIANTS } from './lib/motion.ts';
import type { ReceiptDocumentData } from './lib/receiptExport.ts';

const SuperAdminView = lazy(() => import('./components/SuperAdminView.tsx').then(m => ({ default: m.SuperAdminView })));

export default function App() {
  const ctrl = useAppController();
  const {
    isOnline, store, isMobile, isDark, setIsDark, tabDirection,
    smsNotice, setSmsNotice, showNewTicket, setShowNewTicket,
    defaultBayId, defaultPackageId, checkoutTicket, setCheckoutTicket,
    receiptData, setReceiptData, showMobileMenu, setShowMobileMenu,
    showMobilePowerUp, setShowMobilePowerUp, showMobileNewTicketFlow, setShowMobileNewTicketFlow,
    offlineQueue, runMutation, showSmsFeedback, sendSms,
    handleTenantSwitch, handleStationSwitch, stationModal, openNewTicket, handleLogout, loginSpace,
  } = ctrl;

  const {
    sessionCtx, workspace, workspaceLoading, setWorkspaceLoading, setWorkspaceLoadError,
    workspaceLoadError, analytics, stockAlerts, period, setPeriod, scope, setScope,
    activeTab, setActiveTab, errorMsg, setErrorMsg, authConfigured, authEmailActionsReady,
    authSignupReady, authConfigError, authReady, authSession, applyAuthSession, refreshData,
    space, setSpace,
  } = store;

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => item.id !== 'superadmin' || sessionCtx.actorRole === 'SUPERADMIN'
  );

  if (!authReady) return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] text-sm text-slate-500">Chargement sécurisé…</div>;
  if (!authSession) return <LoginView configured={authConfigured} emailActionsReady={authEmailActionsReady} signupReady={authSignupReady} configError={authConfigError} onLogin={applyAuthSession} space={loginSpace} />;

  if (space === 'admin' && sessionCtx.actorRole === 'SUPERADMIN') {
    return (
      <AdminSpace
        sessionCtx={sessionCtx} isDark={isDark} isSuspended={workspace?.tenant?.status === 'SUSPENDED'}
        onLogout={() => handleLogout(true)} onToggleDark={() => setIsDark(!isDark)}
        onInspectTenant={(tenantId, stationId) => {
          handleTenantSwitch(tenantId, stationId);
          setSpace('app');
          setActiveTab('dashboard');
        }}
        onPlansChanged={() => refreshData(sessionCtx, scope, period)}
      />
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
        <DesktopSidebar
          workspace={workspace} sessionCtx={sessionCtx} visibleNavItems={visibleNavItems}
          activeTab={activeTab} criticalStockCount={stockAlerts.criticalCount} isOnline={isOnline} isDark={isDark}
          onNewStation={() => stationModal.setShowNewStationModal(true)} onStationSwitch={handleStationSwitch}
          onNavigate={setActiveTab} onLogout={() => handleLogout(false)} onToggleDark={() => setIsDark(!isDark)}
        />

        <div className="flex-1 lg:pl-68 flex flex-col min-w-0 pb-20 lg:pb-8 pb-mobile-nav-safe">
          <AppHeader
            workspace={workspace} activeTab={activeTab} isOnline={isOnline}
            onOpenPowerUp={() => setShowMobilePowerUp(true)} onNewTicket={() => openNewTicket(undefined)}
          />

          <main className={`flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-[1440px] w-full mx-auto ${workspace && activeTab !== 'superadmin' ? 'md:pr-22 lg:pr-24' : ''}`}>
            <WorkspaceNotices
              showSuspended={workspace?.tenant?.status === 'SUSPENDED' && activeTab !== 'superadmin'}
              errorMsg={errorMsg} smsNotice={smsNotice}
              onCloseError={() => setErrorMsg('')} onCloseSms={() => setSmsNotice(null)}
            />

            <AnimatePresence mode="wait">
              {activeTab === 'superadmin' && sessionCtx.actorRole === 'SUPERADMIN' ? (
                <motion.div key="superadmin" variants={PAGE_VARIANTS} custom={tabDirection} initial="initial" animate="animate" exit="exit">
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
                  <WorkspaceLoadError
                    key="workspace-load-error" tabDirection={tabDirection} workspaceLoadError={workspaceLoadError}
                    onRetry={() => {
                      setWorkspaceLoading(true);
                      setWorkspaceLoadError('');
                      void refreshData(sessionCtx, scope, period);
                    }}
                  />
                )
              ) : (
                <WorkspaceTabsContent
                  activeTab={activeTab} tabDirection={tabDirection} isMobile={isMobile} isDark={isDark}
                  onToggleDark={() => setIsDark(!isDark)} workspace={workspace} analytics={analytics}
                  sessionCtx={sessionCtx} period={period} scope={scope} stockAlerts={stockAlerts}
                  offlineQueue={offlineQueue} onPeriodChange={setPeriod} onScopeChange={setScope}
                  onSelectStation={handleStationSwitch} onNavigate={setActiveTab} onOpenNewTicket={openNewTicket}
                  onOpenMobileNewTicket={() => setShowMobileNewTicketFlow(true)} onOpenCheckout={setCheckoutTicket}
                  onOpenReceipt={setReceiptData} runMutation={runMutation} showSmsFeedback={showSmsFeedback} sendSms={sendSms}
                />
              )}
            </AnimatePresence>
          </main>
        </div>

        {isMobile && (
          <MobileBottomNav
            activeTab={activeTab as 'dashboard' | 'bays' | 'new-ticket' | 'cash' | 'menu'}
            onTabChange={(tab) => {
              if (tab === 'new-ticket') setShowMobileNewTicketFlow(true);
              else if (tab === 'menu') setShowMobileMenu(true);
              else setActiveTab(tab);
            }}
            criticalStockCount={stockAlerts.criticalCount}
            onMenuOpen={() => setShowMobileMenu(true)}
          />
        )}

        <MobileMenu
          open={showMobileMenu} workspace={workspace} stationId={sessionCtx.stationId}
          visibleNavItems={visibleNavItems} activeTab={activeTab} criticalStockCount={stockAlerts.criticalCount}
          isDark={isDark} onClose={() => setShowMobileMenu(false)} onStationSwitch={handleStationSwitch}
          onNavigate={setActiveTab} onLogout={() => handleLogout(false)} onToggleDark={() => setIsDark(!isDark)}
        />

        <NewStationModal
          showNewStationModal={stationModal.showNewStationModal} workspace={workspace}
          newStationName={stationModal.newStationName} newStationCommune={stationModal.newStationCommune}
          isOnline={isOnline} onClose={() => stationModal.setShowNewStationModal(false)}
          onNameChange={stationModal.setNewStationName} onCommuneChange={stationModal.setNewStationCommune}
          handleCreateStation={stationModal.handleCreateStation}
        />

        <BusinessModals
          workspace={workspace} isMobile={isMobile} showNewTicket={showNewTicket}
          showMobileNewTicketFlow={showMobileNewTicketFlow} defaultBayId={defaultBayId}
          defaultPackageId={defaultPackageId} checkoutTicket={checkoutTicket} receiptData={receiptData}
          queuedTicketIds={offlineQueue.queuedTicketIds} onCloseTicket={() => setShowNewTicket(false)}
          onCloseMobileTicket={() => setShowMobileNewTicketFlow(false)} onCloseCheckout={() => setCheckoutTicket(null)}
          onCloseReceipt={() => setReceiptData(null)} onOpenReceipt={setReceiptData}
          onSubmitOrder={(payload, key) => runMutation(() => createOrder(sessionCtx, payload, key))}
          onConfirmCash={(id, amount, key) => runMutation(() => recordCashPayment(sessionCtx, { ticketId: id, cashReceivedFCFA: amount }, key))}
          onQueueOfflineCash={async (ticket, amount, key) => {
            await enqueueOfflineCashPayment({ ctx: sessionCtx, ticket, cashReceivedFCFA: amount, idempotencyKey: key });
          }}
        />

        {workspace && activeTab !== 'superadmin' && (
          <VerticalPowerUpDock
            workspace={workspace} activeTab={activeTab} criticalStockCount={stockAlerts.criticalCount}
            isOnline={isOnline} mobileOpen={showMobilePowerUp} onCloseMobile={() => setShowMobilePowerUp(false)}
            onQuickTicket={(packageId) => openNewTicket(undefined, packageId)}
            onOpenCheckout={setCheckoutTicket}
            onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
            onNavigate={setActiveTab}
          />
        )}

        {!workspace?.access?.redacted.includes('inventory') && <StockAlertToasts stockAlerts={stockAlerts} onOpenInventory={() => setActiveTab('inventory')} />}

        <OfflineIndicator
          items={offlineQueue.items} pendingCount={offlineQueue.pendingCount}
          conflictCount={offlineQueue.conflictCount} syncedCount={offlineQueue.syncedCount}
          syncing={offlineQueue.syncing} onSyncNow={offlineQueue.syncNow}
          onRetryItem={offlineQueue.retryItem} onRemoveItem={offlineQueue.removeItem}
          onClearSynced={offlineQueue.clearSynced}
        />
      </div>
    </MotionConfig>
  );
}