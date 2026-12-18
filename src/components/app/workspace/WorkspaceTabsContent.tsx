import { missingTabDomains } from '../../../lib/workspaceAccess.ts';
import React, { Suspense, lazy } from 'react';
import { motion } from 'framer-motion';
import { BaysQueueView } from '../../BaysQueueView.tsx';
import { MobileDashboardView } from '../../MobileDashboardView.tsx';
import { CashWorkspace } from '../cash/CashWorkspace.tsx';
import { WorkspaceSecondaryTabs } from './WorkspaceSecondaryTabs.tsx';
import type { NavTab } from '../navigation/navItems.ts';
import { PAGE_VARIANTS } from '../../../lib/motion.ts';
import type { ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  addCashExpense,
  closeCashRegister,
  openCashRegister,
  recordCompensatingRefund,
  sendSmsNotification,
  updateBayStatus,
  updateOrderStatus,
  type SessionContext,
} from '../../../lib/api.ts';
import type { AnalyticsOverview, SmsMessageLog, WashTicket, WorkspaceSnapshot } from '../../../types/erp.ts';
import type { useStockAlerts } from '../../../hooks/useStockAlerts.ts';
import type { useOfflineCashQueue } from '../../../hooks/useOfflineCashQueue.ts';

const DashboardView = lazy(() => import('../../DashboardView.tsx').then(m => ({ default: m.DashboardView })));
const SuspenseFallback = <div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />;

interface Props {
  activeTab: NavTab;
  tabDirection: number;
  isMobile: boolean;
  isDark: boolean;
  onToggleDark: () => void;
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  sessionCtx: SessionContext;
  period: 'today' | '7d' | '30d';
  scope: 'station' | 'ALL';
  stockAlerts: ReturnType<typeof useStockAlerts>;
  offlineQueue: ReturnType<typeof useOfflineCashQueue>;
  onPeriodChange: (p: 'today' | '7d' | '30d') => void;
  onScopeChange: (s: 'station' | 'ALL') => void;
  onSelectStation: (stationId: string) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenNewTicket: (bayId?: string, packageId?: string) => void;
  onOpenMobileNewTicket: () => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (doc: ReceiptDocumentData | null) => void;
  runMutation: (fn: () => Promise<WorkspaceSnapshot>) => Promise<void>;
  showSmsFeedback: (log?: SmsMessageLog | null) => void;
  sendSms: (payload: Parameters<typeof sendSmsNotification>[1]) => Promise<SmsMessageLog>;
}

export function WorkspaceTabsContent(props: Props) {
  const {
    activeTab, tabDirection, isMobile, isDark, onToggleDark, workspace, analytics,
    sessionCtx, period, scope, stockAlerts, offlineQueue, onPeriodChange, onScopeChange,
    onSelectStation, onNavigate, onOpenNewTicket, onOpenMobileNewTicket, onOpenCheckout,
    onOpenReceipt, runMutation, showSmsFeedback, sendSms,
  } = props;

  const missing = missingTabDomains(workspace, activeTab);
  if (missing.length) return <div role="alert" className="p-5 rounded-xl erp-surface">
    Certaines données sont masquées pour votre profil ou votre périmètre : {missing.join(', ')}. Contactez votre administrateur.
  </div>;

  return (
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
          workspace={workspace} analytics={analytics} queuedTicketIds={offlineQueue.queuedTicketIds}
          onOpenNewTicket={onOpenMobileNewTicket}
          onOpenCheckout={(ticketId) => {
            const t = workspace.tickets.find((tk) => tk.id === ticketId);
            if (t) onOpenCheckout(t);
          }}
          onNavigateCash={() => onNavigate('cash')}
          onNavigateBays={() => onNavigate('bays')}
          onNavigateInventory={() => onNavigate('inventory')}
          onSelectStation={onSelectStation}
        />
      )}
      {activeTab === 'dashboard' && !isMobile && (
        <Suspense fallback={SuspenseFallback}>
          <DashboardView
            workspace={workspace} analytics={analytics} queuedTicketIds={offlineQueue.queuedTicketIds}
            period={period} onPeriodChange={onPeriodChange} scope={scope} onScopeChange={onScopeChange}
            onSelectStation={onSelectStation} onOpenNewTicket={() => onOpenNewTicket(undefined)}
            onOpenCheckout={onOpenCheckout} onNavigate={onNavigate}
          />
        </Suspense>
      )}
      {activeTab === 'bays' && (
        <BaysQueueView
          workspace={workspace} queuedTicketIds={offlineQueue.queuedTicketIds}
          onNewTicketInBay={(bayId) => onOpenNewTicket(bayId)}
          onTransitionStatus={(id, payload) =>
            runMutation(async () => {
              const result = await updateOrderStatus(sessionCtx, id, payload);
              if (result.smsLog && (payload.status === 'FINITION' || (payload.status === 'PRET_A_ENCAISSER' && !workspace?.smsLogs?.some(log => log.ticketId === id && log.triggerType === 'AUTO_VEHICLE_READY')))) showSmsFeedback(result.smsLog);
              return result.workspace;
            })
          }
          onSendSms={(ticketId) => sendSms({ ticketId, triggerType: 'MANUAL_RESEND' }).then(() => undefined)}
          onToggleBayMaintenance={(bayId, status) => runMutation(() => updateBayStatus(sessionCtx, bayId, status))}
          onOpenCheckout={onOpenCheckout}
          onOpenReceipt={(doc) => onOpenReceipt(doc as ReceiptDocumentData | null)}
        />
      )}
      {activeTab === 'cash' && (
        <CashWorkspace
          isMobile={isMobile} workspace={workspace} sessionCtx={sessionCtx}
          actorRole={sessionCtx.actorRole} queuedTicketIds={offlineQueue.queuedTicketIds}
          onOpenRegister={(amount, key) => runMutation(() => openCashRegister(sessionCtx, amount, key))}
          onAddExpense={(payload, key) => runMutation(() => addCashExpense(sessionCtx, payload, key))}
          onRefund={(payload, key) => runMutation(() => recordCompensatingRefund(sessionCtx, payload, key))}
          onCloseRegister={(payload, key) => runMutation(() => closeCashRegister(sessionCtx, payload, key))}
          onOpenCheckout={onOpenCheckout}
          onOpenReceipt={(doc) => onOpenReceipt(doc as ReceiptDocumentData | null)}
          onOpenNewTicket={() => onOpenNewTicket()}
        />
      )}
      <WorkspaceSecondaryTabs
        activeTab={activeTab} isMobile={isMobile} isDark={isDark} onToggleDark={onToggleDark}
        workspace={workspace} analytics={analytics} sessionCtx={sessionCtx} stockAlerts={stockAlerts}
        offlineQueue={offlineQueue} runMutation={runMutation} sendSms={sendSms}
      />
    </motion.div>
  );
}
