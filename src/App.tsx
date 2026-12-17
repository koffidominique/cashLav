import React from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useLocation, useNavigate } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { useAuthStore } from './stores/useAuthStore'
import { useDataStore } from './stores/useDataStore'
import { formatInventoryQty } from './utils/helpers'
const DashboardPage = lazy(() => import('./components/DashboardView.tsx').then(m => ({ default: m.DashboardView })))
const BaysPage = lazy(() => import('./components/BaysQueueView.tsx').then(m => ({ default: m.BaysQueueView })))
const CashPage = lazy(() => import('./components/CashRegisterView.tsx').then(m => ({ default: m.CashRegisterView })))
const WashersPage = lazy(() => import('./components/WashersView.tsx').then(m => ({ default: m.WashersView })))
const PlanningPage = lazy(() => import('./components/PlanningView.tsx').then(m => ({ default: m.PlanningView })))
const InventoryPage = lazy(() => import('./components/InventoryView.tsx').then(m => ({ default: m.InventoryView })))
const ClientsPage = lazy(() => import('./components/ClientsTariffsView.tsx').then(m => ({ default: m.ClientsTariffsView })))
const SettingsPage = lazy(() => import('./components/SettingsView.tsx').then(m => ({ default: m.SettingsView })))
const SuperAdminPage = lazy(() => import('./components/SuperAdminView.tsx').then(m => ({ default: m.SuperAdminView })))

export default function App() {

  const NAV_ITEMS = [
    { id: 'dashboard', label: 'Tableau de bord', shortLabel: 'Accueil', icon: null },
    { id: 'bays', label: 'Baies & File', shortLabel: 'Baies', icon: null },
    { id: 'cash', label: 'Caisse & Grand livre', shortLabel: 'Caisse', icon: null },
    { id: 'washers', label: 'Équipe Laveurs', shortLabel: 'Équipe', icon: null },
    { id: 'planning', label: 'Plannings & Présences', shortLabel: 'Planning', icon: null },
    { id: 'inventory', label: 'Stocks Produits', shortLabel: 'Stocks', icon: null },
    { id: 'clients', label: 'Clients & Tarifs', shortLabel: 'Clients', icon: null },
    { id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: null },
{
  const { sessionCtx, setSessionCtx, workspace, setWorkspace, workspaceLoading, setWorkspaceLoading, workspaceLoadError, setWorkspaceLoadError, analytics, setAnalytics, period, setPeriod, scope, setScope, activeTab, setActiveTab, errorMsg, setErrorMsg, authConfigured, setAuthConfigured, authReady, setAuthReady, authSession, setAuthSession, space, setSpace } = useAuthStore()
  const { workspace: dataWorkspace, setWorkspace: setDataWorkspace, workspaceLoading: dataWorkspaceLoading, setWorkspaceLoading: setDataWorkspaceLoading, workspaceLoadError: dataWorkspaceLoadError, setWorkspaceLoadError: setDataWorkspaceLoadError, analytics: dataAnalytics, setAnalytics: setDataAnalytics, stockAlerts, setStockAlerts, runMutation, refreshWorkspace } = useDataStore()
  const location = useLocation()
  const navigate = useNavigate()

  // Admin path handling
  useEffect(() => {
    if (location.pathname === '/admin') {
      setSpace('admin')
      setActiveTab('superadmin')
      navigate('/console', { replace: true })
    } else if (location.pathname === '/console') {
      setSpace('admin')
      setActiveTab('superadmin')
    }
  }, [location.pathname, navigate, setSpace, setActiveTab])

  // Sync tab with URL
  useEffect(() => {
    if (activeTab === 'superadmin' && location.pathname !== '/console') {
      navigate('/console')
    } else if (activeTab !== 'superadmin' && location.pathname === '/console') {
      navigate('/')
    }
  }, [activeTab, location.pathname, navigate])

  // État mobile
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Initialisation auth
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const config = await (async () => ({ configured: true, emailActionsReady: true, signupReady: true })())()
        setAuthConfigured(config.configured)
        setAuthEmailActionsReady(config.emailActionsReady)
        setAuthSignupReady(config.signupReady)
        if (!config.configured) {
          setWorkspace(null)
        }
      } catch (err) {
        setAuthConfigError('API indisponible')
      } finally {
        setAuthReady(true)
      }
    }
    initializeAuth()
  }, [])

  // Rafraîchissement des données
  useEffect(() => {
    if (authReady && authSession && sessionCtx.tenantId) {
      // refreshData(sessionCtx, scope, period)
    }
  }, [authReady, authSession?.accessToken, sessionCtx.tenantId, scope, period])

  // Polling tous les 30s
  useEffect(() => {
    if (!authReady || !sessionCtx.tenantId) return
    const interval = window.setInterval(() => void refreshWorkspace(sessionCtx), 30_000)
    return () => window.clearInterval(interval)
  }, [authReady, sessionCtx.tenantId, refreshWorkspace])

  // Thème
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('ivoirewash_theme')
    return saved ? saved === 'dark' : true
  })
  useEffect(() => {
    const root = document.documentElement
    if (isDark) {
      root.classList.add('dark')
      localStorage.setItem('ivoirewash_theme', 'dark')
    } else {
      root.classList.remove('dark')
      localStorage.setItem('ivoirewash_theme', 'light')
    }
  }, [isDark])

  // État des modales
  const [showNewTicket, setShowNewTicket] = useState(false)
  const [defaultBayId, setDefaultBayId] = useState<string | undefined>(undefined)
  const [defaultPackageId, setDefaultPackageId] = useState<string | undefined>(undefined)
  const [checkoutTicket, setCheckoutTicket] = useState(null)
  const [receiptData, setReceiptData] = useState(null)
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  const [showMobilePowerUp, setShowMobilePowerUp] = useState(false)
  const [showMobileNewTicketFlow, setShowMobileNewTicketFlow] = useState(false)

  // Barre de navigation desktop
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => item.id !== 'superadmin' || sessionCtx.actorRole === 'SUPERADMIN'
  )
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0]

  // État de connexion
  if (!authReady) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] text-sm text-slate-500">Chargement sécurisé…</div>
  }
  if (!authSession) {
    return <LoginView
      configured={authConfigured}
      emailActionsReady={authEmailActionsReady}
      signupReady={authSignupReady}
      configError={''}
      onLogin={() => {}}
      space={location.pathname === '/console' || location.pathname === '/admin' ? 'admin' : space}
    />
  }

  const isAdminSpace = space === 'admin'

  return (...)
  ] as const
}