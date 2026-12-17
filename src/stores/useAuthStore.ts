import { useCallback, useState, useEffect } from 'react'
import { type AuthSession, type SessionContext, authConfig, clearAuth, hasPendingAuthCallback, logout, restoreAuth, getCachedWorkspace } from '../lib/auth'

export type { AuthSession, SessionContext }

export function useAuthStore() {
  const [sessionCtx, setSessionCtx] = useState<SessionContext>({
    tenantId: '',
    stationId: '',
    actorRole: 'TENANT_ADMIN',
    actorEmail: '',
  })
  const [workspace, setWorkspace] = useState(null)
  const [workspaceLoading, setWorkspaceLoading] = useState(true)
  const [workspaceLoadError, setWorkspaceLoadError] = useState('')
  const [analytics, setAnalytics] = useState(null)
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d')
  const [scope, setScope] = useState<'station' | 'ALL'>('ALL')
  const [activeTab, setActiveTab] = useState<'dashboard'>('dashboard')
  const [errorMsg, setErrorMsg] = useState('')
  const [authConfigured, setAuthConfigured] = useState(false)
  const [authReady, setAuthReady] = useState(false)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null)
  const [space, setSpace] = useState<'app' | 'admin' | null>(null)

  const applyAuthSession = useCallback((session: AuthSession) => {
    setAuthSession(session)
    setSessionCtx({ tenantId: session.tenantId, stationId: session.stationId, actorRole: session.actorRole, actorEmail: session.email })
    const cachedWorkspace = getCachedWorkspace(session.tenantId, session.stationId)
    setWorkspace(cachedWorkspace)
    setWorkspaceLoading(!cachedWorkspace)
    setWorkspaceLoadError('')
    setAnalytics(null)
    setSpace(session.actorRole === 'SUPERADMIN' ? 'admin' : 'app')
    setActiveTab(session.actorRole === 'SUPERADMIN' ? 'superadmin' : 'dashboard')
  }, [])

  useEffect(() => {
    const expired = () => { clearAuth(); setAuthSession(null); setWorkspace(null) }
    window.addEventListener('ivoirewash-auth-expired', expired)
    return () => window.removeEventListener('ivoirewash-auth-expired', expired)
  }, [])

  const refreshData = useCallback(async (ctx: SessionContext, currentScope: 'station' | 'ALL', currentPeriod: 'today' | '7d' | '30d') => {
    try {
      const [workspaceResult, analyticsResult] = await Promise.allSettled([
        // fetchWorkspace would be imported from api lib
        { status: 'fulfilled', value: null },
        { status: 'rejected', reason: new Error('Analytics unavailable') },
      ])
      if (workspaceResult.status === 'rejected') throw workspaceResult.reason
      const ws = workspaceResult.value as any
      setWorkspace(ws)
      setWorkspaceLoadError('')
      setAnalytics(analyticsResult.status === 'fulfilled' ? analyticsResult.value : null)
      if (ws?.activeStationId !== ctx.stationId) {
        setSessionCtx(prev => ({ ...prev, stationId: ws.activeStationId }))
      }
    } catch (err) {
      setWorkspaceLoadError('Connexion aux données impossible')
    } finally {
      setWorkspaceLoading(false)
    }
  }, [])

  useEffect(() => {
    if (authReady && authSession && sessionCtx.tenantId) refreshData(sessionCtx, scope, period)
  }, [authReady, authSession?.accessToken, sessionCtx.tenantId, scope, period, refreshData])

  useEffect(() => {
    if (!authReady || !sessionCtx.tenantId) return
    const interval = window.setInterval(() => void refreshData(sessionCtx, scope, period), 30_000)
    return () => window.clearInterval(interval)
  }, [authReady, authSession?.accessToken, sessionCtx.tenantId, scope, period, refreshData])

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
    authReady,
    setAuthReady,
    authSession,
    setAuthSession,
    space,
    setSpace,
  }
}