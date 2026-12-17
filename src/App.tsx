import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CalendarDays,
  CarFront,
  Droplets,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { BaysQueueView } from './components/BaysQueueView.tsx';
import { CashCheckoutModal } from './components/CashCheckoutModal.tsx';
import { lazy, Suspense } from 'react';
// Code splitting : les vues lourdes (recharts, jspdf/html2canvas, tableaux admin)
// sont chargées à la demande pour alléger le bundle principal (PWA mobile 3G).
const CashRegisterView = lazy(() => import('./components/CashRegisterView.tsx').then(m => ({ default: m.CashRegisterView })));
const ClientsTariffsView = lazy(() => import('./components/ClientsTariffsView.tsx').then(m => ({ default: m.ClientsTariffsView })));
const DashboardView = lazy(() => import('./components/DashboardView.tsx').then(m => ({ default: m.DashboardView })));
const InventoryView = lazy(() => import('./components/InventoryView.tsx').then(m => ({ default: m.InventoryView })));
const PlanningView = lazy(() => import('./components/PlanningView.tsx').then(m => ({ default: m.PlanningView })));
const ReceiptExportModal = lazy(() => import('./components/ReceiptExportModal.tsx').then(m => ({ default: m.ReceiptExportModal })));
const SettingsView = lazy(() => import('./components/SettingsView.tsx').then(m => ({ default: m.SettingsView })));
const SuperAdminView = lazy(() => import('./components/SuperAdminView.tsx').then(m => ({ default: m.SuperAdminView })));
const WashersView = lazy(() => import('./components/WashersView.tsx').then(m => ({ default: m.WashersView })));
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { MobileCashRegister } from './components/MobileCashRegister.tsx';
import { MobileDashboardView } from './components/MobileDashboardView.tsx';
import { MobileNewTicketFlow } from './components/MobileNewTicketFlow.tsx';
import { MobilePlanningView } from './components/MobilePlanningView.tsx';
import { NewTicketModal } from './components/NewTicketModal.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { LoginView } from './components/LoginView.tsx';
import { SkeletonCard } from './components/SkeletonLoader.tsx';
import { VerticalPowerUpDock } from './components/VerticalPowerUpDock.tsx';
import { LiveIcon } from './components/LiveIcon.tsx';
import type { ReceiptDocumentData } from './lib/receiptExport.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { useOfflineCashQueue } from './hooks/useOfflineCashQueue.ts';
import { useStockAlerts } from './hooks/useStockAlerts.ts';
import { useAnalyticsEvents } from './hooks/useAnalyticsEvents.ts';
import { enqueueOfflineCashPayment } from './lib/offlineCashQueue.ts';
import { appLogoOf, appNameOf } from './lib/branding.ts';
import { authConfig, clearAuth, hasPendingAuthCallback, logout, restoreAuth, type AuthSession } from './lib/auth.ts';
import {
  addCashExpense,
  closeCashRegister,
  consumeInventoryItem,
  createInventoryItem,
  createOrder,
  createStation,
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
  resetDemoData,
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
  BUTTON_HOVER,
  BUTTON_TAP,
  MODAL_BACKDROP,
  MODAL_PANEL,
  PAGE_VARIANTS,
  SPRING_MODAL,
  SPRING_SNAPPY,
} from './lib/motion.ts';
import {
  formatInventoryQty,
  type AnalyticsOverview,
  type SmsMessageLog,
  type UserRole,
  type WashTicket,
  type WorkspaceSnapshot,
} from './types/erp.ts';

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

const TENANT_OPTIONS = [
  { id: 'tenant-lagunes', label: 'Lagunes Auto Clean CI (5 stations)', defaultStation: 'st-cocody' },
  { id: 'tenant-bouake', label: 'Baoulé Express Wash (Bouaké)', defaultStation: 'st-bouake-1' },
];

const ROLE_OPTIONS: Array<{ role: UserRole; label: string; email: string }> = [
  { role: 'TENANT_ADMIN', label: 'Gérant Entreprise', email: 'gerant@lagunesclean.ci' },
  { role: 'STATION_MANAGER', label: 'Manager Station', email: 'manager@lagunesclean.ci' },
  { role: 'CASHIER', label: 'Caissier Comptoir', email: 'caisse@lagunesclean.ci' },
  { role: 'SUPERADMIN', label: 'SuperAdmin SaaS', email: 'superadmin@washflow.ci' },
];

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
    { id: 'dashboard', label: 'Tableau de bord', shortLabel: 'Accueil', icon: LayoutDashboard },
    { id: 'bays', label: 'Baies & File', shortLabel: 'Baies', icon: CarFront },
    { id: 'cash', label: 'Caisse & Grand livre', shortLabel: 'Caisse', icon: Banknote },
    { id: 'washers', label: 'Équipe Laveurs', shortLabel: 'Équipe', icon: Users },
    { id: 'planning', label: 'Plannings & Présences', shortLabel: 'Planning', icon: CalendarDays },
    { id: 'inventory', label: 'Stocks Produits', shortLabel: 'Stocks', icon: Package },
    { id: 'clients', label: 'Clients & Tarifs', shortLabel: 'Clients', icon: Droplets },
    { id: 'settings', label: 'Paramètres', shortLabel: 'Réglages', icon: Settings },
  ];

export default function App() {
  const isOnline = useOnlineStatus();
  const [sessionCtx, setSessionCtx] = useState<SessionContext>({
    tenantId: '',
    stationId: '',
    actorRole: 'TENANT_ADMIN',
    actorEmail: '',
  });

  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceLoadError, setWorkspaceLoadError] = useState('');
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');
  const [scope, setScope] = useState<'station' | 'ALL'>('ALL');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [errorMsg, setErrorMsg] = useState('');
  const [smsNotice, setSmsNotice] = useState<{ failed: boolean; message: string } | null>(null);
  const [authMode, setAuthMode] = useState<'demo'>('demo');
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authEmailActionsReady, setAuthEmailActionsReady] = useState(false);
  const [authSignupReady, setAuthSignupReady] = useState(false);
  const [authConfigError, setAuthConfigError] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [space, setSpace] = useState<'app' | 'admin' | null>(null);
  const [apiUnavailable, setApiUnavailable] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [showNewTicket, setShowNewTicket] = useState(false);
  const [defaultBayId, setDefaultBayId] = useState<string | undefined>(undefined);
  const [defaultPackageId, setDefaultPackageId] = useState<string | undefined>(undefined);
  const [checkoutTicket, setCheckoutTicket] = useState<WashTicket | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptDocumentData | null>(null);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobilePowerUp, setShowMobilePowerUp] = useState(false);
  const [showMobileNewTicketFlow, setShowMobileNewTicketFlow] = useState(false);
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 1024);

  const location = useLocation();
  const navigate = useNavigate();

  // /admin is kept as an alias for the SuperAdmin console at /console.
  useEffect(() => {
    if (location.pathname === '/admin') {
      setSpace('admin');
      setActiveTab('superadmin');
      navigate('/console', { replace: true });
    } else if (location.pathname === '/console') {
      setSpace('admin');
      setActiveTab('superadmin');
    }
  }, [location.pathname, navigate]);

  // state → URL: keep path in sync with activeTab
  useEffect(() => {
    if (activeTab === 'superadmin' && location.pathname !== '/console') {
      navigate('/console');
    } else if (activeTab !== 'superadmin' && location.pathname === '/console') {
      navigate('/');
    }
  }, [activeTab, location.pathname, navigate]);

  // Direction de navigation : pilote le glissement latéral des transitions de page
  const prevTabRef = useRef(activeTab);
  const [tabDirection, setTabDirection] = useState(1);
  useEffect(() => {
    const order = NAV_ITEMS.map((n) => n.id);
    const prevIndex = order.indexOf(prevTabRef.current);
    const nextIndex = order.indexOf(activeTab);
    if (prevIndex !== nextIndex) {
      setTabDirection(nextIndex > prevIndex ? 1 : -1);
    }
    prevTabRef.current = activeTab;
  }, [activeTab]);

  const [showNewStationModal, setShowNewStationModal] = useState(false);
  const [newStationName, setNewStationName] = useState('');
  const [newStationCommune, setNewStationCommune] = useState('');

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('ivoirewash_theme');
    return saved ? saved === 'dark' : true;
  });

  const applyAuthSession = useCallback((session: AuthSession) => {
    setAuthSession(session);
    setSessionCtx({ tenantId: session.tenantId, stationId: session.stationId, actorRole: session.actorRole, actorEmail: session.email, authMode: 'demo' });
    const cachedWorkspace = getCachedWorkspace(session.tenantId, session.stationId);
    setWorkspace(cachedWorkspace);
    setWorkspaceLoading(!cachedWorkspace);
    setWorkspaceLoadError('');
    setAnalytics(null);
    setSpace(session.actorRole === 'SUPERADMIN' ? 'admin' : 'app');
    setActiveTab(session.actorRole === 'SUPERADMIN' ? 'superadmin' : 'dashboard');
  }, []);

  const activateDemoMode = useCallback(() => {
    setDemoMode(true);
    setApiUnavailable(false);
    setAuthSession({ accessToken: 'demo', refreshToken: 'demo', expiresAt: Date.now() + 86_400_000, email: 'demo@ivoirewash.ci', tenantId: 'demo-tenant', stationId: 'demo-station', actorRole: 'TENANT_ADMIN' });
    setSessionCtx({ tenantId: 'demo-tenant', stationId: 'demo-station', actorRole: 'TENANT_ADMIN', actorEmail: 'demo@ivoirewash.ci' });
    setWorkspace(null);
    setWorkspaceLoading(false);
    setWorkspaceLoadError('');
    setAnalytics(null);
    setSpace('app');
    setActiveTab('dashboard');
    setErrorMsg('');
  }, []);

  useEffect(() => {
    let mounted = true;
    const initializeAuth = async () => {
      try {
        const config = await authConfig();
        if (!mounted) return;
        if (config.mode !== 'demo') {
          // A demo response must never hydrate the cached sample workspace in this app.
          setAuthMode('demo');
          setAuthConfigured(false);
          setAuthEmailActionsReady(false);
          setAuthSignupReady(false);
          setAuthConfigError('Le mode démo est désactivé. Configurez l\'authentification et la base de données pour ouvrir un espace sécurisé.');
          setWorkspace(null);
          return;
        }
        setAuthMode('demo');
        setAuthConfigured(config.configured);
        setAuthEmailActionsReady(config.emailActionsReady);
        setAuthSignupReady(config.signupReady);
        setAuthConfigError('');
        if (!config.configured) {
          // Do not restore an old session or cached workspace against an unconfigured provider.
          clearAuth();
          setWorkspace(null);
        } else if (hasPendingAuthCallback()) {
          // Give signup/recovery links priority over any older tab-local session;
          // LoginView must see the tokens before session restoration can redirect the UI.
          clearAuth();
          setWorkspace(null);
        } else {
          const session = await restoreAuth();
          if (!mounted) return;
          if (session) applyAuthSession(session);
          else setWorkspace(null);
        }
      } catch {
        if (!mounted) return;
        // L'API est indisponible : proposer le mode démo hors ligne au lieu de bloquer.
        setApiUnavailable(true);
        setAuthMode('demo');
        setAuthConfigured(false);
        setAuthEmailActionsReady(false);
        setAuthSignupReady(false);
        setAuthConfigError(import.meta.env.DEV
          ? 'API indisponible : démarrez le backend Go et vérifiez le proxy /api (API_PROXY_TARGET).'
          : 'Le service d’authentification est indisponible. Réessayez plus tard.');
      } finally {
        if (mounted) setAuthReady(true);
      }
    };
    void initializeAuth();
    const expired = () => { clearAuth(); setAuthSession(null); setWorkspace(null); };
    window.addEventListener('ivoirewash-auth-expired', expired);
    return () => { mounted = false; window.removeEventListener('ivoirewash-auth-expired', expired); };
  }, [applyAuthSession]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('ivoirewash_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('ivoirewash_theme', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const refreshData = useCallback(
    async (ctx: SessionContext, currentScope: 'station' | 'ALL', currentPeriod: 'today' | '7d' | '30d') => {
      try {
        const [workspaceResult, analyticsResult] = await Promise.allSettled([
          fetchWorkspace(ctx),
          fetchAnalyticsOverview(
            ctx,
            currentScope === 'ALL' ? 'ALL' : ctx.stationId,
            currentPeriod
          ),
        ]);
        if (workspaceResult.status === 'rejected') throw workspaceResult.reason;
        const ws = workspaceResult.value;
        setWorkspace(ws);
        setWorkspaceLoadError('');
        // Analytics is a non-critical endpoint: a missing/outage analytics route
        // must not hide an otherwise valid operational workspace.
        setAnalytics(analyticsResult.status === 'fulfilled' ? analyticsResult.value : null);
        if (ws.activeStationId !== ctx.stationId) {
          setSessionCtx((prev) => ({ ...prev, stationId: ws.activeStationId }));
        }
      } catch (err) {
        setApiUnavailable(true);
        const cachedWorkspace = getCachedWorkspace(ctx.tenantId, ctx.stationId);
        if (cachedWorkspace) {
          setWorkspace(cachedWorkspace);
        } else {
          const details = err instanceof Error ? err.message : 'Erreur inconnue';
          setWorkspaceLoadError(`Connexion aux données impossible. Vérifiez que l’API est disponible puis réessayez. Détail : ${details}`);
        }
      } finally {
        setWorkspaceLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (authReady && (authMode === 'demo' || authSession) && sessionCtx.tenantId) refreshData(sessionCtx, scope, period);
  }, [authReady, authMode, authSession?.accessToken, sessionCtx.tenantId, sessionCtx.stationId, scope, period, refreshData]);

  useEffect(() => {
    if (!authReady || !sessionCtx.tenantId) return;
    const interval = window.setInterval(() => {
      void refreshData(sessionCtx, scope, period);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [authReady, authMode, authSession?.accessToken, sessionCtx.tenantId, sessionCtx.stationId, scope, period, refreshData]);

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

  const stockAlerts = useStockAlerts(workspace);

  const runMutation = async (fn: () => Promise<WorkspaceSnapshot>) => {
    try {
      setErrorMsg('');
      const updated = await fn();
      if (!isWorkspaceSnapshot(updated)) {
        setErrorMsg('Le serveur a renvoyé un espace incomplet. Rechargez les données avant de continuer.');
        return;
      }
      setWorkspace(updated);
      try {
        const an = await fetchAnalyticsOverview(
          sessionCtx,
          scope === 'ALL' ? 'ALL' : updated.activeStationId,
          period
        );
        setAnalytics(an);
      } catch {
        // Do not report a successful write as failed just because analytics is unavailable.
        setAnalytics(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur opérationnelle';
      setErrorMsg(msg);
      throw err;
    }
  };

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

  const handleRoleChange = (role: UserRole) => {
    const opt = ROLE_OPTIONS.find((r) => r.role === role) ?? ROLE_OPTIONS[0];
    setSessionCtx((prev) => ({ ...prev, actorRole: role, actorEmail: opt.email }));
    if (role === 'SUPERADMIN') {
      setSpace('admin');
      setActiveTab('dashboard');
    } else {
      setSpace('app');
      if (activeTab === 'superadmin') {
        setActiveTab('dashboard');
      }
    }
  };

  const handleTenantSwitch = (tenantId: string, preferredStationId?: string) => {
    const preset = TENANT_OPTIONS.find((t) => t.id === tenantId);
    const nextStation = preferredStationId || preset?.defaultStation || '';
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

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStationName.trim() || !newStationCommune.trim()) return;
    try {
      await runMutation(() =>
        createStation(sessionCtx, {
          name: newStationName.trim(),
          commune: newStationCommune.trim(),
        })
      );
      setNewStationName('');
      setNewStationCommune('');
      setShowNewStationModal(false);
    } catch {
      // errorMsg already set by runMutation
    }
  };

  const openNewTicket = (bayId?: string, packageId?: string) => {
    setDefaultBayId(bayId);
    setDefaultPackageId(packageId);
    setShowNewTicket(true);
  };

  const openSession = workspace?.cashSessions?.find((s) => s.status === 'OUVERTE');
  const activeStation = workspace?.stations?.find((s) => s.id === workspace?.activeStationId);
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => item.id !== 'superadmin' || sessionCtx.actorRole === 'SUPERADMIN'
  );
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  if (!authReady) return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] text-sm text-slate-500">Chargement sécurisé…</div>;
  if (!authSession) return <LoginView configured={authConfigured} emailActionsReady={authEmailActionsReady} signupReady={authSignupReady} configError={authConfigError} onLogin={applyAuthSession} onDemoMode={apiUnavailable ? activateDemoMode : undefined} space={location.pathname === '/console' || location.pathname === '/admin' ? 'admin' : space} />;

  const isAdminSpace = space === 'admin' || (authMode === 'demo' && sessionCtx.actorRole === 'SUPERADMIN');

  // Bannière mode dégradé / démo lorsque l’API est indisponible.
  if (apiUnavailable || demoMode) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.10] px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl overflow-hidden bg-white border border-slate-200 dark:border-white/10 shrink-0">
              <img src="/images/washpilot-mark.png" alt="" className="h-full w-full object-contain p-0.5" />
            </div>
            <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">WashPilot ERP</span>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">Mode dégradé · API backend indisponible</span>
          </div>
          <div className="flex items-center gap-2">
            {!demoMode && (
              <button type="button" onClick={activateDemoMode} className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer">
                Passer en mode démo hors ligne
              </button>
            )}
            {demoMode && (
              <button type="button" onClick={() => { setDemoMode(false); setAuthSession(null); setWorkspace(null); setSpace(null); }} className="min-h-[40px] px-3.5 rounded-xl bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-300 dark:hover:bg-white/[0.06] cursor-pointer">
                Quitter le mode démo
              </button>
            )}
            <button type="button" onClick={() => setIsDark(!isDark)} className="min-h-[44px] px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
              {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
            </button>
          </div>
        </header>
        <main className="flex-1 px-6 py-6 max-w-[1440px] w-full mx-auto">
          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-6 text-sm leading-relaxed text-rose-700 dark:text-rose-300">
            <strong>API backend indisponible.</strong> La base de données PostgreSQL n’est pas joignable depuis cet environnement ({import.meta.env.DEV ? 'vérifiez API_PROXY_TARGET' : 'réseau restreint'}). Les fonctionnalités de lecture/écriture des données sont désactivées.
          </div>
          {demoMode && (
            <div className="mt-6 rounded-2xl border border-cyan-500/20 bg-cyan-500/10 p-6 text-sm leading-relaxed text-cyan-700 dark:text-cyan-300">
              <strong>Mode démo activé.</strong> Vous pouvez naviguer dans l’interface et explorer les écrans. Les données sont vides (aucune entreprise, station, ticket ou caisse). Pour retrouver vos données réelles, restaurez la connexion au backend et quittez le mode démo.
            </div>
          )}
          {!demoMode && (
            <div className="mt-6 flex items-center justify-center">
              <button type="button" onClick={activateDemoMode} className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer shadow-lg shadow-cyan-950/10 transition hover:-translate-y-0.5">
                Passer en mode démo hors ligne
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (isAdminSpace) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col">
          <header className="sticky top-0 z-30 h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.10] px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="brand-conic-frame brand-conic-static w-9 h-9 rounded-xl shrink-0">
                <div className="brand-conic-inner rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                  <img src="/images/washpilot-mark.png" alt="" className="w-full h-full object-contain p-0.5" />
                </div>
              </div>
              <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">WashPilot SuperAdmin</span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">Console du propriétaire de la plateforme · Espèces FCFA</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={async () => { await logout(); setAuthSession(null); setWorkspace(null); setSpace(null); }} className="min-h-[40px] px-3.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer">
                <LogOut className="w-4 h-4" /> Déconnexion
              </button>
              <button type="button" onClick={() => setIsDark(!isDark)} className="min-h-[44px] px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                {isDark ? 'Mode sombre actif' : 'Mode clair actif'}
                {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
              </button>
            </div>
          </header>
          <main className="flex-1 px-6 py-6 max-w-[1440px] w-full mx-auto">
            {workspace?.tenant?.status === 'SUSPENDED' && (
              <div className="mb-5 rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs font-medium text-rose-500">
                Compte entreprise suspendu par le SuperAdmin WashFlow.
              </div>
            )}
            <SuperAdminView
              sessionCtx={sessionCtx}
              onInspectTenant={(tenantId, stationId) => {
                handleTenantSwitch(tenantId, stationId);
                if (authMode === 'demo') handleRoleChange('TENANT_ADMIN');
                setSpace('app');
                setActiveTab('dashboard');
              }}
              onPlansChanged={() => refreshData(sessionCtx, scope, period)}
            />
          </main>
        </div>
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#101622] border-r border-slate-200 dark:border-white/[0.10] shadow-[10px_0_32px_-12px_rgba(2,6,23,0.12)] dark:shadow-[14px_0_40px_-10px_rgba(0,0,0,0.75)] px-4 py-5 justify-between overflow-y-auto z-20">
          <div className="space-y-5">
            <div className="px-2">
              <div className="flex items-center gap-2.5">
                <div className="brand-conic-frame brand-conic-static w-10 h-10 rounded-2xl shrink-0">
                  <div className="brand-conic-inner rounded-[14px] bg-white overflow-hidden flex items-center justify-center">
                    <img src={appLogoOf(workspace?.tenant)} alt="" className="w-full h-full object-contain p-0.5" />
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                    {appNameOf(workspace?.tenant)}
                    <span className="ml-1.5 align-middle inline-flex items-center rounded-md bg-cyan-500/12 border border-cyan-500/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-cyan-600 dark:text-cyan-300">
                      ERP
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {workspace?.tenant?.name ?? 'Lagunes Auto Clean CI'}
                  </div>
                </div>
              </div>
            </div>

            {/* Station & Context Switchers */}
            <div className="space-y-2.5 px-1">
              <div>
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-cyan-500" /> Station active
                  </span>
                  {(sessionCtx.actorRole === 'TENANT_ADMIN' ||
                    sessionCtx.actorRole === 'SUPERADMIN') && (
                      <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        disabled={!isOnline}
                        onClick={() => setShowNewStationModal(true)}
                        className="text-cyan-500 hover:underline disabled:opacity-45 cursor-pointer"
                      >
                        + Station
                      </motion.button>
                    )}
                </div>
                <select
                  value={workspace?.activeStationId ?? sessionCtx.stationId}
                  onChange={(e) => handleStationSwitch(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                >
                  {(workspace?.stations ?? []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name} ({st.commune})
                    </option>
                  ))}
                </select>
              </div>

              {authMode === 'demo' && <div>
                <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  <Building2 className="w-3 h-3 text-cyan-500" /> Entreprise (Isolation)
                </label>
                <select
                  value={sessionCtx.tenantId}
                  onChange={(e) => handleTenantSwitch(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-cyan-500"
                >
                  {TENANT_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>}

              {authMode === 'demo' && <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Profil RBAC actif
                </label>
                <select
                  value={sessionCtx.actorRole}
                  onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                  className="w-full min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-700 dark:text-slate-300 focus:outline-none focus:border-cyan-500"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 px-1">{sessionCtx.actorEmail} · {sessionCtx.actorRole}</div>
            </div>

            <nav className="space-y-1.5" aria-label="Navigation principale">
              {visibleNavItems.map((item, navIndex) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const invAlertCount =
                  item.id === 'inventory' && workspace?.plan?.entitlements?.allowInventoryModule
                    ? stockAlerts.criticalCount
                    : 0;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ x: active ? 0 : 3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setActiveTab(item.id)}
                    className={`relative w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${active
                      ? 'text-cyan-600 dark:text-cyan-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-active-indicator"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-xl bg-cyan-500/12 border border-cyan-500/35 shadow-[0_6px_18px_-6px_rgba(6,182,212,0.45)]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-3 min-w-0">
                      <LiveIcon
                        icon={Icon}
                        className="w-4 h-4 shrink-0"
                        idle="none"
                        delay={navIndex * 0.04}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {invAlertCount > 0 && (
                      <span
                        title={`${invAlertCount} stock(s) critique(s)`}
                        className="relative z-10 inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-rose-500 shrink-0"
                      >
                        <LiveIcon
                          icon={AlertTriangle}
                          className="w-3.5 h-3.5"
                          idle="wiggle"
                          hoverable={false}
                        />
                        <span>{invAlertCount}</span>
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-white/[0.10]">
            {workspace && (
              <div className="px-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Plan {workspace.plan.name}</span>
                <span className="font-mono">
                  {workspace.stations.length}/{workspace.plan.entitlements.maxStations} sites
                </span>
              </div>
            )}
            <PWAInstallButton />
            <button type="button" onClick={async () => { await logout(); setAuthSession(null); setWorkspace(null); }} className="w-full min-h-[40px] px-3 rounded-xl text-xs text-rose-500 inline-flex items-center gap-2"><LogOut className="w-4 h-4" />Déconnexion</button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.015, y: -1 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setIsDark(!isDark)}
              className="w-full min-h-[44px] flex items-center justify-between px-3.5 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <span>{isDark ? 'Mode sombre actif' : 'Mode clair actif'}</span>
              {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
            </motion.button>
          </div>
        </aside>

        {/* Main Content Frame */}
        <div className="flex-1 lg:pl-68 flex flex-col min-w-0 pb-20 lg:pb-8 pb-mobile-nav-safe">
          <header className="sticky top-0 z-30 h-14 sm:h-16 bg-slate-50/90 dark:bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-200 dark:border-white/[0.10] shadow-[0_8px_24px_-12px_rgba(2,6,23,0.18)] dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.8)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="lg:hidden flex items-center gap-2 shrink-0">
                <span className="brand-conic-frame brand-conic-static w-8 h-8 rounded-xl">
                  <span className="brand-conic-inner rounded-[10px] bg-white overflow-hidden flex items-center justify-center">
                    <img src={appLogoOf(workspace?.tenant)} alt="" className="w-full h-full object-contain p-0.5" />
                  </span>
                </span>
                <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
                  {appNameOf(workspace?.tenant)}
                </span>
              </span>
              <span className="hidden lg:inline text-sm font-semibold text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
                · {activeStation?.name ?? 'Station'} · Espèces FCFA
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeTab !== 'superadmin' && workspace && (
                <motion.button
                  type="button"
                  whileTap={BUTTON_TAP}
                  onClick={() => setShowMobilePowerUp(true)}
                  aria-label="Ouvrir Power-Up Services Primordiaux"
                  className="md:hidden min-h-[40px] px-2.5 rounded-xl erp-surface-sub bg-white dark:bg-[#131A26] text-xs font-semibold text-cyan-600 dark:text-cyan-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>Power-Up</span>
                </motion.button>
              )}
              {activeTab !== 'superadmin' && (
                <motion.button
                  type="button"
                  whileHover={BUTTON_HOVER}
                  whileTap={BUTTON_TAP}
                  disabled={!workspace || !isOnline || workspace.tenant?.status === 'SUSPENDED'}
                  onClick={() => openNewTicket(undefined)}
                  className="min-h-[40px] sm:min-h-[42px] px-3.5 sm:px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-cyan inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Nouveau lavage</span>
                </motion.button>
              )}
            </div>
          </header>

          <main
            className={`flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-[1440px] w-full mx-auto ${workspace && activeTab !== 'superadmin' ? 'md:pr-22 lg:pr-24' : ''
              }`}
          >
            {workspace?.tenant?.status === 'SUSPENDED' && activeTab !== 'superadmin' && (
              <div className="mb-5 rounded-xl bg-rose-500/15 border border-rose-500/40 shadow-[0_12px_28px_-10px_rgba(244,63,94,0.35)] px-4 py-3 text-xs font-medium text-rose-500">
                Compte entreprise suspendu par le SuperAdmin WashFlow : toutes les opérations sont bloquées jusqu’à réactivation.
              </div>
            )}

            <AnimatePresence>
              {errorMsg && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.98 }}
                  className="mb-5 rounded-xl bg-rose-500/10 border border-rose-500/35 shadow-[0_12px_28px_-10px_rgba(244,63,94,0.3)] px-4 py-3 text-xs font-medium text-rose-500 flex items-center justify-between gap-3"
                >
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg('')}
                    className="text-rose-400 hover:text-rose-200 cursor-pointer"
                  >
                    Fermer
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {smsNotice && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  role="status"
                  className={`mb-5 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${smsNotice.failed ? 'bg-rose-500/10 border-rose-500/35 text-rose-500' : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'}`}
                >
                  <span>{smsNotice.message}</span>
                  <button type="button" onClick={() => setSmsNotice(null)} className="cursor-pointer hover:underline">Fermer</button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {activeTab === 'superadmin' ? (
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
                        if (authMode === 'demo') handleRoleChange('TENANT_ADMIN');
                        setActiveTab('dashboard');
                      }}
                      onPlansChanged={() => refreshData(sessionCtx, scope, period)}
                    />
                  </Suspense>
                </motion.div>
              ) : !workspace ? (
                workspaceLoading ? (
                  <motion.div
                    key="loading"
                    variants={PAGE_VARIANTS}
                    custom={tabDirection}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    role="status"
                    aria-label="Chargement des données"
                    className="grid grid-cols-2 lg:grid-cols-4 gap-4"
                  >
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-28 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse"
                      />
                    ))}
                  </motion.div>
                ) : (
                  <motion.section
                    key="workspace-load-error"
                    variants={PAGE_VARIANTS}
                    custom={tabDirection}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    role="alert"
                    className="mx-auto flex min-h-[260px] max-w-xl flex-col items-center justify-center rounded-2xl bg-white dark:bg-[#131A26] erp-surface px-6 py-10 text-center"
                  >
                    {demoMode ? (
                      <>
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-cyan-500/15 text-cyan-500">
                          <Sun className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                          Mode démo — aucune donnée
                        </h2>
                        <p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
                          Vous explorez l’interface en mode démo hors ligne. Aucune entreprise, station, ticket ou caisse n’est affichée. Pour récupérer vos données réelles, restaurez la connexion au backend et quittez le mode démo.
                        </p>
                        <button
                          type="button"
                          onClick={() => { setDemoMode(false); setAuthSession(null); setWorkspace(null); setSpace(null); }}
                          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-slate-950 erp-cta-cyan transition-colors hover:bg-cyan-400"
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Quitter le mode démo
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
                          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                        </div>
                        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                          Impossible de charger l’espace
                        </h2>
                        <p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">
                          {workspaceLoadError || 'Le serveur de données ne répond pas. Vérifiez la connexion puis réessayez.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspaceLoading(true);
                            setWorkspaceLoadError('');
                            void refreshData(sessionCtx, scope, period);
                          }}
                          className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-slate-950 erp-cta-cyan transition-colors hover:bg-cyan-400"
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          Réessayer
                        </button>
                      </>
                    )}
                  </motion.section>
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
                  {activeTab === 'cash' && isMobile && (
                    <MobileCashRegister
                      workspace={workspace}
                      sessionCtx={sessionCtx}
                      actorRole={sessionCtx.actorRole}
                      queuedTicketIds={offlineQueue.queuedTicketIds}
                      onOpenRegister={(floatAmt, key) =>
                        runMutation(() => openCashRegister(sessionCtx, floatAmt, key))
                      }
                      onAddExpense={(payload, key) =>
                        runMutation(() => addCashExpense(sessionCtx, payload, key))
                      }
                      onRefund={(payload, key) =>
                        runMutation(() => recordCompensatingRefund(sessionCtx, payload, key))
                      }
                      onCloseRegister={(payload, key) =>
                        runMutation(() => closeCashRegister(sessionCtx, payload, key))
                      }
                      onOpenCheckout={(t) => setCheckoutTicket(t)}
                      onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
                    />
                  )}
                  {activeTab === 'cash' && !isMobile && (
                    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}><CashRegisterView
                      workspace={workspace}
                      sessionCtx={sessionCtx}
                      actorRole={sessionCtx.actorRole}
                      queuedTicketIds={offlineQueue.queuedTicketIds}
                      onOpenRegister={(floatAmt, key) =>
                        runMutation(() => openCashRegister(sessionCtx, floatAmt, key))
                      }
                      onAddExpense={(payload, key) =>
                        runMutation(() => addCashExpense(sessionCtx, payload, key))
                      }
                      onRefund={(payload, key) =>
                        runMutation(() => recordCompensatingRefund(sessionCtx, payload, key))
                      }
                      onCloseRegister={(payload, key) =>
                        runMutation(() => closeCashRegister(sessionCtx, payload, key))
                      }
                      onOpenCheckout={(t) => setCheckoutTicket(t)}
                      onOpenReceipt={(doc) => setReceiptData(doc as ReceiptDocumentData | null)}
                    /></Suspense>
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
                      onResetDemo={async () => {
                        try {
                          setErrorMsg('');
                          await resetDemoData(sessionCtx);
                          await refreshData(sessionCtx, scope, period);
                        } catch (err) {
                          setErrorMsg(err instanceof Error ? err.message : 'Erreur opérationnelle');
                          throw err;
                        }
                      }}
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

        {/* Mobile "Plus" Bottom Sheet Drawer */}
        <AnimatePresence>
          {showMobileMenu && (
            <motion.div
              variants={MODAL_BACKDROP}
              initial="initial"
              animate="animate"
              exit="exit"
              className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm"
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0, transition: SPRING_MODAL }}
                exit={{ y: '100%', transition: { duration: 0.2 } }}
                className="w-full max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#131A26] erp-modal p-5 pb-8 space-y-4"
              >
                <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-base text-slate-900 dark:text-white">
                    Stations, Profils & Modules
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMobileMenu(false)}
                    aria-label="Fermer le menu"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  <select
                    value={workspace?.activeStationId ?? sessionCtx.stationId}
                    onChange={(e) => handleStationSwitch(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                  >
                    {(workspace?.stations ?? []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.commune})
                      </option>
                    ))}
                  </select>

                  {authMode === 'demo' && <select
                    value={sessionCtx.actorRole}
                    onChange={(e) => {
                      handleRoleChange(e.target.value as UserRole);
                      setShowMobileMenu(false);
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                  >
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.role} value={r.role}>
                        Profil : {r.label}
                      </option>
                    ))}
                  </select>}
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {visibleNavItems.slice(3).map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    const invAlertCount =
                      item.id === 'inventory' && workspace?.plan?.entitlements?.allowInventoryModule
                        ? stockAlerts.criticalCount
                        : 0;
                    return (
                      <motion.button
                        key={item.id}
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => {
                          setActiveTab(item.id);
                          setShowMobileMenu(false);
                        }}
                        className={`min-h-[48px] flex items-center justify-between gap-3 px-4 rounded-xl text-sm font-medium ${active
                          ? 'bg-cyan-500/15 border border-cyan-500/35 text-cyan-400'
                          : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-700 dark:text-slate-200'
                          }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="w-4 h-4" />
                          <span>{item.label}</span>
                        </span>
                        {invAlertCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums font-bold text-rose-500">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{invAlertCount}</span>
                          </span>
                        )}
                      </motion.button>
                    );
                  })}
                </div>

                <div className="pt-2 space-y-2.5 border-t border-slate-200 dark:border-white/[0.08]">
                  <PWAInstallButton />
                  <button type="button" onClick={async () => { await logout(); setAuthSession(null); setWorkspace(null); }} className="w-full min-h-[40px] px-3 rounded-xl text-xs text-rose-500 inline-flex items-center gap-2"><LogOut className="w-4 h-4" />Déconnexion</button>
                  <button
                    type="button"
                    onClick={() => setIsDark(!isDark)}
                    className="w-full min-h-[44px] flex items-center justify-between px-4 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    <span>{isDark ? 'Mode sombre actif' : 'Mode clair actif'}</span>
                    {isDark ? <Moon className="w-4 h-4 text-cyan-400" /> : <Sun className="w-4 h-4 text-amber-500" />}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* New Station Modal */}
        <AnimatePresence>
          {showNewStationModal && (
            <motion.div
              variants={MODAL_BACKDROP}
              initial="initial"
              animate="animate"
              exit="exit"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
            >
              <motion.form
                variants={MODAL_PANEL}
                initial="initial"
                animate="animate"
                exit="exit"
                onSubmit={handleCreateStation}
                className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Ajouter une nouvelle station
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewStationModal(false)}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Plafond actuel ({workspace?.plan?.name}) : {workspace?.stations?.length ?? 0} /{' '}
                  {workspace?.plan?.entitlements?.maxStations ?? 1} station(s).
                </p>
                <input
                  type="text"
                  value={newStationName}
                  onChange={(e) => setNewStationName(e.target.value)}
                  placeholder="Nom (ex: Station Bingerville)"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
                <input
                  type="text"
                  value={newStationCommune}
                  onChange={(e) => setNewStationCommune(e.target.value)}
                  placeholder="Commune (ex: Bingerville)"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
                <div className="flex justify-end gap-2 pt-2">
                  <motion.button
                    whileTap={BUTTON_TAP}
                    type="button"
                    onClick={() => setShowNewStationModal(false)}
                    className="min-h-[42px] px-4 rounded-xl erp-surface-sub text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Annuler
                  </motion.button>
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={!isOnline}
                    className="min-h-[42px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                  >
                    Créer la station
                  </motion.button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modals */}
        <AnimatePresence>
          {workspace && showNewTicket && (
            <NewTicketModal
              key="new-ticket-modal"
              workspace={workspace}
              defaultBayId={defaultBayId}
              defaultPackageId={defaultPackageId}
              onClose={() => setShowNewTicket(false)}
              onSubmit={(payload, key) =>
                runMutation(() => createOrder(sessionCtx, payload, key))
              }
            />
          )}
        </AnimatePresence>

        {isMobile && (
          <AnimatePresence>
            {workspace && showMobileNewTicketFlow && (
              <MobileNewTicketFlow
                key="mobile-new-ticket-flow"
                workspace={workspace}
                defaultBayId={defaultBayId}
                defaultPackageId={defaultPackageId}
                onClose={() => setShowMobileNewTicketFlow(false)}
                onSubmit={(payload, key) =>
                  runMutation(() => createOrder(sessionCtx, payload, key))
                }
              />
            )}
          </AnimatePresence>
        )}

        <AnimatePresence>
          {workspace && checkoutTicket && (
            <CashCheckoutModal
              key={`checkout-${checkoutTicket.id}`}
              ticket={checkoutTicket}
              workspace={workspace}
              stationName={activeStation?.name ?? 'Station'}
              commune={activeStation?.commune ?? 'Abidjan'}
              cashSessionOpen={Boolean(openSession)}
              isQueuedOffline={offlineQueue.queuedTicketIds.has(checkoutTicket.id)}
              onClose={() => setCheckoutTicket(null)}
              onOpenReceiptPreview={(doc) => setReceiptData(doc)}
              onConfirmCash={(id, amount, key) =>
                runMutation(() => recordCashPayment(sessionCtx, { ticketId: id, cashReceivedFCFA: amount }, key))
              }
              onQueueOfflineCash={async (t, cashReceivedFCFA, key) => {
                await enqueueOfflineCashPayment({
                  ctx: sessionCtx,
                  ticket: t,
                  cashReceivedFCFA,
                  idempotencyKey: key,
                });
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {receiptData && (
            <ReceiptExportModal
              key="receipt-export-modal"
              receipt={receiptData}
              onClose={() => setReceiptData(null)}
            />
          )}
        </AnimatePresence>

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

        {/* Automatic Floating Stock Alert Toasts */}
        <div
          aria-live="assertive"
          className="fixed top-20 right-4 md:right-22 z-50 w-[calc(100%-2rem)] max-w-sm space-y-2 pointer-events-none"
        >
          <AnimatePresence>
            {stockAlerts.activeToasts.map((toast) => (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, x: 24, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.96 }}
                transition={SPRING_SNAPPY}
                role="alert"
                className="pointer-events-auto rounded-2xl bg-white/95 dark:bg-[#131A26]/95 backdrop-blur-md border border-rose-500/45 shadow-[0_18px_40px_-10px_rgba(244,63,94,0.4)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                        {toast.severity === 'URGENT'
                          ? 'Alerte stock critique urgente'
                          : 'Seuil critique atteint'}{' '}
                        · {toast.stationName}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                        {toast.itemName}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                        Reste {formatInventoryQty(toast.quantityMilli, toast.unit)} (seuil{' '}
                        {formatInventoryQty(toast.minThresholdMilli, toast.unit)})
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fermer la notification"
                    onClick={() => stockAlerts.dismissToast(toast.id)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => stockAlerts.acknowledgeAlert(toast.id)}
                    className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Acquitter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('inventory');
                      stockAlerts.dismissToast(toast.id);
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Ouvrir Stocks
                  </button>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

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