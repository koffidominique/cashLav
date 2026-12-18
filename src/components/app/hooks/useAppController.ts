import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useOnlineStatus } from '../../../hooks/useOnlineStatus.ts';
import { useOfflineCashQueue } from '../../../hooks/useOfflineCashQueue.ts';
import { useAnalyticsEvents } from '../../../hooks/useAnalyticsEvents.ts';
import { logout } from '../../../lib/auth.ts';
import {
  fetchAnalyticsOverview,
  getCachedWorkspace,
  isWorkspaceSnapshot,
  sendSmsNotification,
} from '../../../lib/api.ts';
import type { ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import { useAuthStore } from '../../../stores/useAuthStore.ts';
import type { SmsMessageLog, WashTicket, WorkspaceSnapshot } from '../../../types/erp.ts';
import { useAppDisplay } from './useAppDisplay.ts';
import { useNewStation } from '../stations/useNewStation.ts';
import { createWorkspaceMutation } from '../workspace/createWorkspaceMutation.ts';

export function useAppController() {
  const isOnline = useOnlineStatus();
  const store = useAuthStore();
  const {
    sessionCtx, setSessionCtx, setWorkspace, setWorkspaceLoading,
    setWorkspaceLoadError, setAnalytics, period, scope, setScope,
    activeTab, setActiveTab, setErrorMsg, authReady, authSession,
    setAuthSession, refreshData, space, setSpace,
  } = store;

  const [smsNotice, setSmsNotice] = useState<{ failed: boolean; message: string } | null>(null);
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [defaultBayId, setDefaultBayId] = useState<string | undefined>(undefined);
  const [defaultPackageId, setDefaultPackageId] = useState<string | undefined>(undefined);
  const [checkoutTicket, setCheckoutTicket] = useState<WashTicket | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptDocumentData | null>(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobilePowerUp, setShowMobilePowerUp] = useState(false);
  const [showMobileNewTicketFlow, setShowMobileNewTicketFlow] = useState(false);
  const display = useAppDisplay(activeTab);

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
        fetchAnalyticsOverview(sessionCtx, scope === 'ALL' ? 'ALL' : ws.activeStationId, period)
          .then(setAnalytics)
          .catch(() => { });
      },
      [sessionCtx, scope, period, setWorkspace, setAnalytics, setErrorMsg]
    )
  );

  const runMutation = createWorkspaceMutation({ sessionCtx, scope, period, setWorkspace, setWorkspaceLoadError, setAnalytics, setErrorMsg });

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

  const stationModal = useNewStation(sessionCtx, runMutation);

  const openNewTicket = (bayId?: string, packageId?: string) => {
    setDefaultBayId(bayId);
    setDefaultPackageId(packageId);
    setShowNewTicket(true);
  };

  const handleLogout = async (clearSpace = false) => {
    await logout();
    setAuthSession(null);
    setWorkspace(null);
    if (clearSpace) setSpace(null);
  };

  return {
    isOnline, store, location, ...display,
    smsNotice, setSmsNotice, showNewTicket, setShowNewTicket,
    defaultBayId, defaultPackageId, checkoutTicket, setCheckoutTicket,
    receiptData, setReceiptData, showMobileMenu, setShowMobileMenu,
    showMobilePowerUp, setShowMobilePowerUp, showMobileNewTicketFlow, setShowMobileNewTicketFlow,
    offlineQueue, runMutation, showSmsFeedback, sendSms,
    handleTenantSwitch, handleStationSwitch, stationModal, openNewTicket, handleLogout,
    loginSpace: (location.pathname === '/console' || location.pathname === '/admin' ? 'admin' : space) as 'app' | 'admin' | null,
  };
}
