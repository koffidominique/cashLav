import { useCallback, useEffect, useRef, useState } from 'react';
import { clearAuth, type AuthSession } from '../lib/auth.ts';
import {
  fetchAnalyticsOverview,
  fetchWorkspace,
  getCachedWorkspace,
  type SessionContext,
} from '../lib/api.ts';
import { useDataStore } from './useDataStore.ts';
import { bootstrapAuth } from './authBootstrap.ts';
import { UserRole } from '../types/erp.ts';

export type { AuthSession, SessionContext };

type NavTab =
  | 'dashboard'
  | 'bays'
  | 'cash'
  | 'washers'
  | 'planning'
  | 'inventory'
  | 'clients'
  | 'settings'
  | 'superadmin';

export function useAuthStore() {
  const [sessionCtx, setSessionCtx] = useState<SessionContext>({
    tenantId: '',
    stationId: '',
    actorRole: 'TENANT_ADMIN',
    actorEmail: '',
  });
  const [verifiedIdentity, setVerifiedIdentity] = useState<{
    userId: string;
    tenantId: string;
    stationId: string;
    role: UserRole;
    verifiedEmail: string;
    isEmailVerified: boolean;
  }>({
    userId: '',
    tenantId: '',
    stationId: '',
    role: 'TENANT_ADMIN',
    verifiedEmail: '',
    isEmailVerified: false,
  });
  const {
    workspace,
    setWorkspace,
    workspaceLoading,
    setWorkspaceLoading,
    workspaceLoadError,
    setWorkspaceLoadError,
    analytics,
    setAnalytics,
    stockAlerts,
  } = useDataStore();
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');
  const [scope, setScope] = useState<'station' | 'ALL'>('ALL');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [errorMsg, setErrorMsg] = useState('');
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authEmailActionsReady, setAuthEmailActionsReady] = useState(false);
  const [authSignupReady, setAuthSignupReady] = useState(false);
  const [authConfigError, setAuthConfigError] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [space, setSpace] = useState<'app' | 'admin' | null>(null);
  const requestGeneration = useRef(0);

  const applyAuthSession = useCallback((session: AuthSession) => {
    requestGeneration.current += 1;
    setAuthSession(session);
    setSessionCtx({
      tenantId: session.tenantId,
      stationId: session.stationId,
      actorRole: session.actorRole,
      actorEmail: session.email,
    });
    setVerifiedIdentity({
      userId: session.tenantId,
      tenantId: session.tenantId,
      stationId: session.stationId,
      role: session.actorRole,
      verifiedEmail: session.email,
      isEmailVerified: false,
    });
    const cached = getCachedWorkspace(session.tenantId, session.stationId);
    setWorkspace(cached);
    setWorkspaceLoading(!cached);
    setWorkspaceLoadError('');
    setAnalytics(null);
    setSpace(session.actorRole === 'SUPERADMIN' ? 'admin' : 'app');
    setActiveTab(session.actorRole === 'SUPERADMIN' ? 'superadmin' : 'dashboard');
  }, []);

  useEffect(() => {
    let mounted = true;
    let expiredDuringBootstrap = false;
    void bootstrapAuth()
      .then(({ config, session }) => {
        if (!mounted || expiredDuringBootstrap) return;
        setAuthConfigured(config.configured);
        setAuthEmailActionsReady(config.emailActionsReady);
        setAuthSignupReady(config.signupReady);
        setAuthConfigError('');
        if (session) applyAuthSession(session);
      })
      .catch(() => {
        if (mounted)
          setAuthConfigError(
            'Le service d\'authentification est indisponible. R\'essayez plus tard.',
          );
      })
      .finally(() => {
        if (mounted) setAuthReady(true);
      });
    const expired = () => {
      expiredDuringBootstrap = true;
      requestGeneration.current += 1;
      clearAuth();
      setAuthSession(null);
      setWorkspace(null);
      setAnalytics(null);
    };
    window.addEventListener('ivoirewash-auth-expired', expired);
    return () => {
      mounted = false;
      requestGeneration.current += 1;
      window.removeEventListener('ivoirewash-auth-expired', expired);
    };
  }, [applyAuthSession]);

  const refreshData = useCallback(
    async (
      ctx: SessionContext,
      currentScope: 'station' | 'ALL',
      currentPeriod: 'today' | '7d' | '30d',
    ) => {
      const generation = ++requestGeneration.current;
      try {
        const [workspaceResult, analyticsResult] = await Promise.allSettled([
          fetchWorkspace(ctx),
          fetchAnalyticsOverview(
            ctx,
            currentScope === 'ALL' ? 'ALL' : ctx.stationId,
            currentPeriod,
          ),
        ]);
        if (generation !== requestGeneration.current) return;
        if (workspaceResult.status === 'rejected') throw workspaceResult.reason;
        const ws = workspaceResult.value;
        setWorkspace(ws);
        setWorkspaceLoadError('');
        setAnalytics(
          analyticsResult.status === 'fulfilled' ? analyticsResult.value : null,
        );
        if (ws.activeStationId !== ctx.stationId) {
          setSessionCtx((prev) => ({
            ...prev,
            stationId: ws.activeStationId,
          }));
          setVerifiedIdentity((prev) => ({
            userId: String(prev.userId),
            tenantId: String(prev.tenantId),
            stationId: ws.activeStationId,
            role: prev.role as UserRole,
            verifiedEmail: String(prev.verifiedEmail),
            isEmailVerified: prev.isEmailVerified,
          }));
        }
      } catch {
        if (generation === requestGeneration.current)
          setWorkspaceLoadError('Connexion aux données impossible');
      } finally {
        if (generation === requestGeneration.current)
          setWorkspaceLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!authReady || !authSession || !sessionCtx.tenantId) return;
    void refreshData(sessionCtx, scope, period);
    const interval = window.setInterval(
      () => void refreshData(sessionCtx, scope, period),
      30_000,
    );
    return () => {
      window.clearInterval(interval);
      requestGeneration.current += 1;
    };
  }, [authReady, authSession, sessionCtx, scope, period, refreshData]);

  return {
    sessionCtx,
    setSessionCtx,
    workspace,
    setWorkspace,
    workspaceLoading,
    setWorkspaceLoading,
    workspaceLoadError,
    setWorkspaceLoadError,
    analytics,
    setAnalytics,
    stockAlerts,
    period,
    setPeriod,
    scope,
    setScope,
    activeTab,
    setActiveTab,
    errorMsg,
    setErrorMsg,
    authConfigured,
    setAuthConfigured,
    authEmailActionsReady,
    authSignupReady,
    authConfigError,
    authReady,
    setAuthReady,
    authSession,
    setAuthSession,
    applyAuthSession,
    refreshData,
    space,
    setSpace,
    verifiedIdentity,
    setVerifiedIdentity,
  };
}