import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  CreditCard,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import {
  adminApproveSubscriptionRequest,
  adminListSubscriptionRequests,
  adminRejectSubscriptionRequest,
  createTenantAdmin,
  fetchSuperAdminOverview,
  recordSubscriptionPayment,
  setTenantPlan,
  setTenantStatus,
  updatePlanConfig,
  type SessionContext,
} from '../lib/api.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  VIEW_VARIANTS,
} from '../lib/motion.ts';
import {
  formatFCFA,
  type PlanCode,
  type PlanEntitlements,
  type SubscriptionPlanConfig,
  type SubscriptionRequest,
  type SuperAdminOverview,
  type TenantStatus,
} from '../types/erp.ts';

interface SuperAdminViewProps {
  sessionCtx: SessionContext;
  onInspectTenant: (tenantId: string, stationId?: string) => void;
  onPlansChanged: () => void;
}

type SuperTab = 'requests' | 'tenants' | 'plans' | 'billing' | 'audit';

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  sessionCtx,
  onInspectTenant,
  onPlansChanged,
}) => {
  const isOnline = useOnlineStatus();
  const [subTab, setSubTab] = useState<SuperTab>('tenants');
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [draftPlans, setDraftPlans] = useState<
    Record<PlanCode, { monthlyPriceFCFA: number; entitlements: PlanEntitlements }>
  >({} as Record<PlanCode, { monthlyPriceFCFA: number; entitlements: PlanEntitlements }>);

  const [showNewTenant, setShowNewTenant] = useState(false);
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantEmail, setNewTenantEmail] = useState('');
  const [newTenantPlan, setNewTenantPlan] = useState<PlanCode>('PRO');
  const [newStationName, setNewStationName] = useState('');
  const [newCommune, setNewCommune] = useState('Abidjan · Plateau');

  const [payTenantId, setPayTenantId] = useState('');
  const [payPlanCode, setPayPlanCode] = useState<PlanCode>('PRO');
  const [payAmount, setPayAmount] = useState(160000);
  const [payPeriod, setPayPeriod] = useState('Décembre 2026');
  const [payRef, setPayRef] = useState('ESP-SAAS-');

  // File d'approbation des demandes d'abonnement client.
  const [subRequests, setSubRequests] = useState<SubscriptionRequest[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchSuperAdminOverview({
        ...sessionCtx,
        actorRole: 'SUPERADMIN',
      });
      setOverview(data);
      const map = {} as Record<
        PlanCode,
        { monthlyPriceFCFA: number; entitlements: PlanEntitlements }
      >;
      for (const p of data.plans) {
        map[p.code] = {
          monthlyPriceFCFA: p.monthlyPriceFCFA,
          entitlements: { ...p.entitlements },
        };
      }
      setDraftPlans(map);
      if (!payTenantId && data.tenants[0]) {
        setPayTenantId(data.tenants[0].id);
        setPayPlanCode(data.tenants[0].planCode);
      }
      try {
        setSubRequests(await adminListSubscriptionRequests(adminCtxStatic(sessionCtx)));
      } catch {
        setSubRequests([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur chargement SuperAdmin');
    } finally {
      setLoading(false);
    }
  }, [sessionCtx, payTenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const adminCtx: SessionContext = { ...sessionCtx, actorRole: 'SUPERADMIN' };
  // adminCtx est reconstruit à chaque rendu ; pour loadData (useCallback) un
  // instantané stable suffit.
  const adminCtxStatic = (ctx: SessionContext): SessionContext => ({ ...ctx, actorRole: 'SUPERADMIN' });

  const handleSubscriptionDecision = async (req: SubscriptionRequest, decision: 'approve' | 'reject') => {
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      if (decision === 'approve') {
        await adminApproveSubscriptionRequest(adminCtx, req.id);
        setFeedback(`Demande de ${req.tenantName} approuvée : offre ${req.planCode} activée.`);
      } else {
        await adminRejectSubscriptionRequest(adminCtx, req.id, { reason: 'Rejeté depuis la console SuperAdmin' });
        setFeedback(`Demande de ${req.tenantName} rejetée.`);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur traitement demande');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePlan = async (plan: SubscriptionPlanConfig) => {
    if (!isOnline) return;
    const draft = draftPlans[plan.code];
    if (!draft) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await updatePlanConfig(adminCtx, plan.code, draft);
      await loadData();
      onPlansChanged();
      setFeedback(`Offre ${plan.name} mise à jour dynamiquement pour toutes les entreprises.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour offre');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !newTenantName.trim() || !newTenantEmail.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await createTenantAdmin(adminCtx, {
        name: newTenantName.trim(),
        ownerEmail: newTenantEmail.trim(),
        planCode: newTenantPlan,
        initialStationName: newStationName.trim() || `${newTenantName.trim()} Centrale`,
        initialCommune: newCommune.trim() || 'Abidjan',
      });
      setNewTenantName('');
      setNewTenantEmail('');
      setNewStationName('');
      setShowNewTenant(false);
      await loadData();
      setFeedback('Nouvelle entreprise cliente et station initiale provisionnées.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur création client');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (tenantId: string, status: TenantStatus) => {
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await setTenantStatus(adminCtx, tenantId, status);
      await loadData();
      onPlansChanged();
      setFeedback(
        status === 'SUSPENDED'
          ? 'Entreprise suspendue : toutes ses opérations sont bloquées immédiatement.'
          : 'Entreprise réactivée.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur changement statut');
    } finally {
      setBusy(false);
    }
  };

  const handlePlanChange = async (tenantId: string, planCode: PlanCode) => {
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await setTenantPlan(adminCtx, tenantId, planCode);
      await loadData();
      onPlansChanged();
      setFeedback(`Plan de l’entreprise basculé vers ${planCode}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur changement plan');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !payTenantId || !payPeriod.trim() || !payRef.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await recordSubscriptionPayment(adminCtx, {
        tenantId: payTenantId,
        planCode: payPlanCode,
        amountFCFA: payAmount,
        periodLabel: payPeriod.trim(),
        reference: payRef.trim(),
      });
      setPayRef('ESP-SAAS-');
      await loadData();
      onPlansChanged();
      setFeedback('Paiement d’abonnement enregistré et validité prolongée de 30 jours.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur paiement abonnement');
    } finally {
      setBusy(false);
    }
  };

  const updateDraftField = (
    code: PlanCode,
    patch: Partial<{ monthlyPriceFCFA: number } & PlanEntitlements>
  ) => {
    setDraftPlans((prev) => {
      const current = prev[code];
      if (!current) return prev;
      const { monthlyPriceFCFA, ...entPatch } = patch;
      return {
        ...prev,
        [code]: {
          monthlyPriceFCFA:
            monthlyPriceFCFA !== undefined ? monthlyPriceFCFA : current.monthlyPriceFCFA,
          entitlements: {
            ...current.entitlements,
            ...entPatch,
          },
        },
      };
    });
  };

  if (loading && !overview) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-32 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse"
          />
        ))}
      </div>
    );
  }

  const totalStations = overview?.stations.length ?? 0;
  const activeTenants = overview?.tenants.filter((t) => t.status === 'ACTIVE').length ?? 0;
  const totalSaasCollected =
    overview?.subscriptionPayments.reduce((s, p) => s + p.amountFCFA, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-cyan-500" />
            <span>Portail SuperAdmin SaaS · WashFlow CI</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pilotage centralisé des entreprises, plafonds d’abonnements dynamiques et piste d’audit
          </p>
        </div>
        <motion.button
          whileHover={BUTTON_HOVER}
          whileTap={BUTTON_TAP}
          type="button"
          onClick={loadData}
          className="min-h-[42px] px-3.5 rounded-xl erp-surface-sub text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Actualiser</span>
        </motion.button>
      </div>

      {!isOnline && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs font-medium text-amber-500 flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Hors-ligne : modifications SaaS bloquées jusqu’au retour de la connexion.</span>
        </div>
      )}

      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-500"
          >
            {feedback}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {errorMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs font-medium text-rose-500"
          >
            {errorMsg}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 sm:grid-cols-3 gap-4"
      >
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Entreprises clientes</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {activeTenants} / {overview?.tenants.length ?? 0} actives
          </div>
        </motion.div>
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Stations déployées</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-cyan-500">
            {totalStations} stations
          </div>
        </motion.div>
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Revenus SaaS encaissés</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-500">
            {formatFCFA(totalSaasCollected)}
          </div>
        </motion.div>
      </motion.div>

      {/* Sub-navigation with layoutId indicator */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/[0.08] pb-3">
        {[
          { id: 'requests' as const, label: 'Demandes d’abonnement', icon: ShieldCheck },
          { id: 'tenants' as const, label: 'Entreprises & Stations', icon: Building2 },
          { id: 'plans' as const, label: 'Offres & Limites (Dynamique)', icon: Layers },
          { id: 'billing' as const, label: 'Paiements Abonnements', icon: CreditCard },
          { id: 'audit' as const, label: 'Journal d’audit immuable', icon: FileText },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'text-slate-950'
                  : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-600 dark:text-slate-300'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="superadmin-subtab-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-xl bg-cyan-500 erp-cta-cyan"
                />
              )}
              <Icon className="relative z-10 w-4 h-4" />
              <span className="relative z-10">{tab.label}</span>
            </motion.button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {subTab === 'requests' && (
          <motion.section
            key="sa-requests"
            variants={VIEW_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 overflow-x-auto"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              File d’approbation — demandes d’abonnement, renouvellement et changement d’offre
            </h3>
            {subRequests.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aucune demande enregistrée pour le moment.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-500">
                    <th className="py-2 pr-3 font-medium">Entreprise</th>
                    <th className="py-2 pr-3 font-medium">Offre / Période</th>
                    <th className="py-2 pr-3 font-medium">Référence</th>
                    <th className="py-2 pr-3 text-right font-medium">Montant</th>
                    <th className="py-2 pr-3 font-medium">Statut</th>
                    <th className="py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {subRequests.map((req) => {
                    const pending = req.status === 'PENDING_REVIEW';
                    return (
                      <tr key={req.id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                          {req.tenantName}
                          <div className="text-slate-400 font-normal">{req.requestedBy}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                          {req.planCode} · {req.periodLabel}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-slate-500">{req.reference}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatFCFA(req.amountFCFA)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              req.status === 'APPROVED'
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : req.status === 'REJECTED'
                                  ? 'bg-rose-500/15 text-rose-500'
                                  : 'bg-amber-500/15 text-amber-500'
                            }`}
                          >
                            {req.status === 'APPROVED'
                              ? 'Approuvée'
                              : req.status === 'REJECTED'
                                ? 'Rejetée'
                                : 'En attente'}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          {pending ? (
                            <div className="inline-flex gap-1.5">
                              <motion.button
                                whileTap={BUTTON_TAP}
                                type="button"
                                disabled={busy || !isOnline}
                                onClick={() => void handleSubscriptionDecision(req, 'approve')}
                                className="min-h-[34px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-[11px] font-semibold erp-cta-emerald cursor-pointer"
                              >
                                Approuver
                              </motion.button>
                              <motion.button
                                whileTap={BUTTON_TAP}
                                type="button"
                                disabled={busy || !isOnline}
                                onClick={() => void handleSubscriptionDecision(req, 'reject')}
                                className="min-h-[34px] px-3 rounded-lg bg-rose-500/90 hover:bg-rose-500 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Refuser
                              </motion.button>
                            </div>
                          ) : (
                            <span className="text-slate-400">
                              {req.reviewedBy ? `Traité par ${req.reviewedBy}` : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </motion.section>
        )}

        {subTab === 'tenants' && overview && (
          <motion.section
            key="sa-tenants"
            variants={VIEW_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Portefeuille des entreprises ({overview.tenants.length})
              </h3>
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="button"
                disabled={!isOnline}
                onClick={() => setShowNewTenant(!showNewTenant)}
                className="min-h-[42px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nouvelle entreprise</span>
              </motion.button>
            </div>

            <AnimatePresence>
              {showNewTenant && (
                <motion.form
                  initial={{ opacity: 0, y: -10, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
                  exit={{ opacity: 0, y: -8, scale: 0.985, transition: { duration: 0.16 } }}
                  onSubmit={handleCreateTenant}
                  className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
                >
                  <div className="lg:col-span-2">
                    <label className="block text-xs text-slate-500 mb-1">Raison sociale *</label>
                    <input
                      type="text"
                      value={newTenantName}
                      onChange={(e) => setNewTenantName(e.target.value)}
                      placeholder="Ex: Abidjan Wash Group"
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Email gérant *</label>
                    <input
                      type="email"
                      value={newTenantEmail}
                      onChange={(e) => setNewTenantEmail(e.target.value)}
                      placeholder="dir@wash.ci"
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Offre</label>
                    <select
                      value={newTenantPlan}
                      onChange={(e) => setNewTenantPlan(e.target.value as PlanCode)}
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                    >
                      {overview.plans.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">1ère station</label>
                    <input
                      type="text"
                      value={newStationName}
                      onChange={(e) => setNewStationName(e.target.value)}
                      placeholder="Station Plateau"
                      className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={busy || !isOnline}
                    className="min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald cursor-pointer"
                  >
                    Créer client
                  </motion.button>
                </motion.form>
              )}
            </AnimatePresence>

            <div className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                      <th className="py-3.5 px-5 font-medium">Entreprise</th>
                      <th className="py-3.5 px-4 font-medium">Offre</th>
                      <th className="py-3.5 px-4 text-right font-medium">Stations</th>
                      <th className="py-3.5 px-4 text-right font-medium">CA mois (Espèces)</th>
                      <th className="py-3.5 px-4 font-medium">Statut</th>
                      <th className="py-3.5 px-5 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {overview.tenants.map((t) => {
                      const planObj = overview.plans.find((p) => p.code === t.planCode);
                      const firstSt = overview.stations.find((s) => s.tenantId === t.id);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors">
                          <td className="py-3.5 px-5">
                            <div className="font-semibold text-slate-900 dark:text-white">{t.name}</div>
                            <div className="text-[11px] font-mono text-slate-500">{t.ownerEmail}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              disabled={busy || !isOnline}
                              value={t.planCode}
                              onChange={(e) => handlePlanChange(t.id, e.target.value as PlanCode)}
                              className="min-h-[36px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs font-medium text-slate-900 dark:text-white"
                            >
                              {overview.plans.map((p) => (
                                <option key={p.code} value={p.code}>
                                  {p.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                            {t.stationCount} / {planObj?.entitlements.maxStations ?? '?'}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-500">
                            {formatFCFA(t.monthlyCashCollectedFCFA)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`font-semibold ${
                                t.status === 'ACTIVE'
                                  ? 'text-emerald-500'
                                  : t.status === 'SUSPENDED'
                                    ? 'text-rose-500'
                                    : 'text-amber-500'
                              }`}
                            >
                              {t.status === 'ACTIVE'
                                ? 'Actif'
                                : t.status === 'SUSPENDED'
                                  ? 'Suspendu'
                                  : 'Essai'}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={BUTTON_TAP}
                              type="button"
                              onClick={() => onInspectTenant(t.id, firstSt?.id)}
                              className="px-2.5 py-1.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              Ouvrir espace
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.03 }}
                              whileTap={BUTTON_TAP}
                              type="button"
                              disabled={busy || !isOnline}
                              onClick={() =>
                                handleStatusChange(
                                  t.id,
                                  t.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
                                )
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                t.status === 'SUSPENDED'
                                  ? 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                                  : 'bg-rose-500/15 text-rose-500 hover:bg-rose-500/25'
                              }`}
                            >
                              {t.status === 'SUSPENDED' ? 'Réactiver' : 'Suspendre'}
                            </motion.button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.section>
        )}

        {subTab === 'plans' && overview && (
          <motion.section
            key="sa-plans"
            variants={VIEW_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="grid grid-cols-1 lg:grid-cols-3 gap-5"
          >
            {overview.plans.map((plan) => {
              const draft = draftPlans[plan.code];
              if (!draft) return null;
              return (
                <motion.div
                  key={plan.code}
                  whileHover={CARD_HOVER_LIFT}
                  className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {plan.name}
                        </h3>
                        <span className="font-mono text-xs font-semibold text-cyan-500">
                          {plan.code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {plan.description}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="col-span-3">
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Tarif mensuel (FCFA)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          value={draft.monthlyPriceFCFA}
                          onChange={(e) =>
                            updateDraftField(plan.code, {
                              monthlyPriceFCFA: Math.max(0, Math.round(Number(e.target.value))),
                            })
                          }
                          className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="col-span-1">
                        <label className="block text-[11px] text-slate-500 mb-1">Max stations</label>
                        <input
                          type="number"
                          min={1}
                          value={draft.entitlements.maxStations}
                          onChange={(e) =>
                            updateDraftField(plan.code, {
                              maxStations: Math.max(1, Math.round(Number(e.target.value))),
                            })
                          }
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-sm font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-1">Max utilisateurs</label>
                        <input
                          type="number"
                          min={1}
                          value={draft.entitlements.maxUsers}
                          onChange={(e) =>
                            updateDraftField(plan.code, {
                              maxUsers: Math.max(1, Math.round(Number(e.target.value))),
                            })
                          }
                          className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.06] text-xs">
                      {[
                        {
                          key: 'allowCrossStationAnalytics' as const,
                          label: 'Vue consolidée multi-stations',
                        },
                        { key: 'allowInventoryModule' as const, label: 'Module Stocks & Produits' },
                        { key: 'allowLoyaltyCRM' as const, label: 'CRM & Fidélité (10e offert)' },
                        {
                          key: 'allowCompensatingRefunds' as const,
                          label: 'Remboursements compensatoires',
                        },
                      ].map((toggle) => (
                        <label
                          key={toggle.key}
                          className="flex items-center justify-between gap-2 cursor-pointer py-1"
                        >
                          <span className="text-slate-700 dark:text-slate-300">{toggle.label}</span>
                          <input
                            type="checkbox"
                            checked={draft.entitlements[toggle.key]}
                            onChange={(e) =>
                              updateDraftField(plan.code, { [toggle.key]: e.target.checked })
                            }
                            className="w-4 h-4 accent-cyan-500 rounded"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() => handleSavePlan(plan)}
                    className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Appliquer les limites sans redéployer</span>
                  </motion.button>
                </motion.div>
              );
            })}
          </motion.section>
        )}

        {subTab === 'billing' && overview && (
          <motion.div
            key="sa-billing"
            variants={VIEW_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="grid grid-cols-1 lg:grid-cols-12 gap-5"
          >
            <form
              onSubmit={handleRecordPayment}
              className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 space-y-3.5"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Enregistrer un règlement d’abonnement (Espèces / Virement agence)
              </h3>
              <select
                value={payTenantId}
                onChange={(e) => setPayTenantId(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
              >
                {overview.tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={payPlanCode}
                  onChange={(e) => setPayPlanCode(e.target.value as PlanCode)}
                  className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                >
                  {overview.plans.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Math.max(0, Math.round(Number(e.target.value))))}
                  className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
                  required
                />
              </div>
              <input
                type="text"
                value={payPeriod}
                onChange={(e) => setPayPeriod(e.target.value)}
                placeholder="Période (ex: Décembre 2026)"
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                required
              />
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Référence bordereau / reçu"
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs font-mono text-slate-900 dark:text-white"
                required
              />
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={busy || !isOnline}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald cursor-pointer"
              >
                Valider paiement & prolonger 30j
              </motion.button>
            </form>

            <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 overflow-x-auto">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Historique des encaissements SaaS ({overview.subscriptionPayments.length})
              </h3>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-500">
                    <th className="py-2 pr-3 font-medium">Entreprise</th>
                    <th className="py-2 pr-3 font-medium">Période & Réf</th>
                    <th className="py-2 text-right font-medium">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {overview.subscriptionPayments.map((sp) => {
                    const tenantName =
                      overview.tenants.find((t) => t.id === sp.tenantId)?.name ?? sp.tenantId;
                    return (
                      <tr key={sp.id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                          {tenantName} · {sp.planCode}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-500 font-mono">
                          {sp.periodLabel} · {sp.reference}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-500">
                          {formatFCFA(sp.amountFCFA)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}

        {subTab === 'audit' && overview && (
          <motion.section
            key="sa-audit"
            variants={VIEW_VARIANTS}
            initial="initial"
            animate="animate"
            exit="exit"
            className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 overflow-x-auto"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Journal d’audit global ({overview.auditLogs.length} événements)
            </h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-500">
                  <th className="py-2 pr-3 font-medium">Horodatage</th>
                  <th className="py-2 pr-3 font-medium">Acteur</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 font-medium">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {overview.auditLogs.slice(0, 40).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-white/[0.02] transition-colors">
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('fr-FR', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {log.actorEmail} ({log.actorRole})
                    </td>
                    <td className="py-2 pr-3 font-mono font-semibold text-cyan-500 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2 text-slate-700 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
};
