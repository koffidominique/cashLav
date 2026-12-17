import { useCallback, useState, useEffect } from 'react'
import { type WorkspaceSnapshot } from '../types/erp'

export function useDataStore() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null)
  const [workspaceLoading, setWorkspaceLoading] = useState(true)
  const [workspaceLoadError, setWorkspaceLoadError] = useState('')
  const [analytics, setAnalytics] = useState(null)
  const [stockAlerts, setStockAlerts] = useState({
    evaluatedItems: [],
    criticalItems: [],
    criticalCount: 0,
    alertHistory: [],
    soundEnabled: false,
    browserPermission: false,
    toggleSound: () => {},
    requestBrowserPermission: () => {},
    acknowledgeAlert: () => {},
    acknowledgeAll: () => {},
  })

  const runMutation = useCallback(async <T>(fn: () => Promise<T>) => {
    try {
      const result = await fn()
      return { success: true, data: result }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Erreur inconnue' }
    }
  }, [])

  const refreshWorkspace = useCallback(async (ctx: any) => {
    try {
      // This would call fetchWorkspace from api lib
      const cached = null // getCachedWorkspace(ctx.tenantId, ctx.stationId)
      setWorkspace(cached)
      setWorkspaceLoading(false)
      setWorkspaceLoadError('')
      return { success: true, workspace: cached }
    } catch (err) {
      setWorkspaceLoadError('Erreur de chargement')
      return { success: false, error: err instanceof Error ? err.message : 'Erreur inconnue' }
    }
  }, [])

  return {
    workspace,
    setWorkspace,
    workspaceLoading,
    setWorkspaceLoading,
    workspaceLoadError,
    setWorkspaceLoadError,
    analytics,
    setAnalytics,
    stockAlerts,
    setStockAlerts,
    runMutation,
    refreshWorkspace,
  }
}