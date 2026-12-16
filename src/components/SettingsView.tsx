import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  CarFront,
  Check,
  Database,
  Image as ImageIcon,
  MessageSquare,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Tag,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { SessionContext } from '../lib/api.ts';
import { DEFAULT_APP_LOGO, downscaleImageToDataUrl } from '../lib/branding.ts';
import type { ReceiptFormat } from '../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
} from '../lib/motion.ts';
import { SmsGatewaySettingsPanel } from './SmsGatewaySettingsPanel.tsx';
import { RBACPanel } from './RBACPanel.tsx';
import { CatalogPanel } from './CatalogPanel.tsx';
import {
  formatFCFA,
  VEHICLE_CATEGORY_LABELS,
  type PlanCode,
  type SmsGatewayProvider,
  type SmsMessageLog,
  type UserRole,
  type VehicleCategory,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

type SettingsSection = 'company' | 'bays' | 'tariffs' | 'catalog' | 'sms' | 'preferences';

type SubscriptionAction = 'new' | 'renew' | 'upgrade';

interface SettingsViewProps {
  workspace: WorkspaceSnapshot;
  actorRole: UserRole;
  isDark: boolean;
  onToggleDark: () => void;
  offlinePendingCount: number;
  offlineConflictCount: number;
  offlineSyncedCount: number;
  offlineSyncing: boolean;
  onSyncOfflineQueue: () => Promise<unknown>;
  onClearSyncedOfflineQueue: () => Promise<void>;
  onSaveCompanyStation: (payload: {
    tenantName?: string;
    ownerEmail?: string;
    stationName?: string;
    stationCode?: string;
    commune?: string;
    phone?: string;
    receiptFooter?: string;
    defaultOpeningFloatFCFA?: number;
    appName?: string;
    appLogo?: string;
  }) => Promise<void>;
  onCreateBay: (payload: { name: string; bayType: string }) => Promise<void>;
  onUpdateBayConfig: (bayId: string, payload: { name: string; bayType: string }) => Promise<void>;
  onSaveTariffs: (payload: {
    packages: Array<{
      id: string;
      durationMinutes: number;
      commissionRatePercent: number;
      pricesFCFA: Record<VehicleCategory, number>;
    }>;
    options: Array<{ id: string; priceFCFA: number }>;
  }) => Promise<void>;
  onSaveSmsConfig: (payload: {
    enabled?: boolean;
    provider?: SmsGatewayProvider;
    senderId?: string;
    templateText?: string;
    costPerSmsFCFA?: number;
    simulateFailureRatePercent?: number;
  }) => Promise<void>;
  onSendSms: (payload: {
    ticketId?: string;
    recipientPhone?: string;
    clientName?: string;
    customMessage?: string;
    triggerType?: 'MANUAL_RESEND' | 'GATEWAY_TEST';
  }) => Promise<SmsMessageLog>;
  onResetDemo: () => Promise<void>;
  sessionCtx: SessionContext;
  onSubmitSubscriptionRequest: (
    action: SubscriptionAction,
    payload: { planCode: PlanCode; amountFCFA: number; periodLabel: string; reference: string }
  ) => Promise<void>;
}

const CATEGORIES: VehicleCategory[] = ['BERLINE', 'SUV_4X4', 'PICKUP', 'MOTO', 'MINICAR'];
const RECEIPT_PREF_KEY = 'ivoirewash_default_receipt_format';

const SECTIONS: Array<{
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'company', label: 'Entreprise & Station', icon: Building2 },
  { id: 'bays', label: 'Postes & Baies', icon: CarFront },
  { id: 'tariffs', label: 'Tarifs & Commissions', icon: Tag },
  { id: 'catalog', label: 'Catalogue métier', icon: Database },
  { id: 'sms', label: 'Passerelle SMS CI', icon: MessageSquare },
  { id: 'preferences', label: 'PWA & Préférences', icon: SlidersHorizontal },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  workspace,
  actorRole,
  isDark,
  onToggleDark,
  offlinePendingCount,
  offlineConflictCount,
  offlineSyncedCount,
  offlineSyncing,
  onSyncOfflineQueue,
  onClearSyncedOfflineQueue,
  onSaveCompanyStation,
  onCreateBay,
  onUpdateBayConfig,
  onSaveTariffs,
  onSaveSmsConfig,
  onSendSms,
  onResetDemo,
  sessionCtx,
  onSubmitSubscriptionRequest,
}) => {
  const isOnline = useOnlineStatus();
  const activeStation =
    workspace.stations.find((s) => s.id === workspace.activeStationId) ?? workspace.stations[0];

  const [section, setSection] = useState<SettingsSection>('company');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const canEditStation = actorRole !== 'CASHIER';
  const canEditTenantAndTariffs = actorRole === 'TENANT_ADMIN' || actorRole === 'SUPERADMIN';

  // Section 1: Company & Station State
  const [tenantName, setTenantName] = useState(workspace.tenant.name);
  const [ownerEmail, setOwnerEmail] = useState(workspace.tenant.ownerEmail);
  const [stationName, setStationName] = useState(activeStation?.name ?? '');
  const [stationCode, setStationCode] = useState(activeStation?.code ?? '');
  const [commune, setCommune] = useState(activeStation?.commune ?? '');
  const [stationPhone, setStationPhone] = useState(activeStation?.phone ?? '+225 07 00 00 00 00');
  const [receiptFooter, setReceiptFooter] = useState(
    activeStation?.receiptFooter ?? 'Merci de votre confiance — Paiement espèces uniquement.'
  );
  const [defaultFloat, setDefaultFloat] = useState<number>(
    activeStation?.defaultOpeningFloatFCFA ?? 25000
  );
  // Marque blanche : nom & logo personnalisés par le propriétaire
  const [appName, setAppName] = useState(workspace.tenant.appName ?? '');
  const [appLogo, setAppLogo] = useState(workspace.tenant.appLogo ?? '');
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleLogoFile = async (file: File | undefined) => {
    if (!file || !canEditTenantAndTariffs) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Fichier image requis (PNG ou JPEG).');
      return;
    }
    setLogoBusy(true);
    setErrorMsg('');
    try {
      const dataUrl = await downscaleImageToDataUrl(file, 256);
      setAppLogo(dataUrl);
      setFeedback('Logo chargé — pensez à enregistrer les paramètres.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de lire cette image.');
    } finally {
      setLogoBusy(false);
    }
  };

  // Section 2: Bays State
  const [newBayName, setNewBayName] = useState('');
  const [newBayType, setNewBayType] = useState('Haute Pression');
  const [bayEdits, setBayEdits] = useState<Record<string, { name: string; bayType: string }>>({});

  // Section 3: Tariffs & Options State
  const [pkgEdits, setPkgEdits] = useState<
    Record<
      string,
      {
        durationMinutes: number;
        commissionRatePercent: number;
        pricesFCFA: Record<VehicleCategory, number>;
      }
    >
  >({});
  const [optEdits, setOptEdits] = useState<Record<string, number>>({});

  // Section 4: Local Preferences & Reset Confirmation
  const [defaultReceiptFmt, setDefaultReceiptFmt] = useState<ReceiptFormat>(() => {
    const saved = localStorage.getItem(RECEIPT_PREF_KEY);
    return saved === 'thermal-58' || saved === 'a4-pdf' ? saved : 'thermal-80';
  });
  const [confirmReset, setConfirmReset] = useState(false);

  // Abonnement : demande initiale, renouvellement ou changement d'offre.
  const [subOpen, setSubOpen] = useState(false);
  const [subAction, setSubAction] = useState<SubscriptionAction>('new');
  const [subPlan, setSubPlan] = useState<PlanCode>(workspace.plan.code);
  const [subPeriod, setSubPeriod] = useState('1 mois');
  const [subAmount, setSubAmount] = useState(workspace.plan.monthlyPriceFCFA);
  const [subRef, setSubRef] = useState('');

  // Sync local form fields when switching station or tenant
  useEffect(() => {
    setTenantName(workspace.tenant.name);
    setOwnerEmail(workspace.tenant.ownerEmail);
  }, [workspace.tenant.id, workspace.tenant.name, workspace.tenant.ownerEmail]);

  useEffect(() => {
    if (!activeStation) return;
    setStationName(activeStation.name);
    setStationCode(activeStation.code);
    setCommune(activeStation.commune);
    setStationPhone(activeStation.phone ?? '+225 07 00 00 00 00');
    setReceiptFooter(
      activeStation.receiptFooter ?? 'Merci de votre confiance — Paiement espèces uniquement.'
    );
    setDefaultFloat(activeStation.defaultOpeningFloatFCFA ?? 25000);
  }, [
    activeStation?.id,
    activeStation?.name,
    activeStation?.code,
    activeStation?.commune,
    activeStation?.phone,
    activeStation?.receiptFooter,
    activeStation?.defaultOpeningFloatFCFA,
  ]);

  useEffect(() => {
    const nextBays: Record<string, { name: string; bayType: string }> = {};
    for (const b of workspace.bays) {
      nextBays[b.id] = { name: b.name, bayType: b.bayType };
    }
    setBayEdits(nextBays);
  }, [workspace.bays]);

  useEffect(() => {
    const nextPkgs: Record<
      string,
      {
        durationMinutes: number;
        commissionRatePercent: number;
        pricesFCFA: Record<VehicleCategory, number>;
      }
    > = {};
    for (const p of workspace.packages) {
      nextPkgs[p.id] = {
        durationMinutes: p.durationMinutes,
        commissionRatePercent: p.commissionRatePercent,
        pricesFCFA: { ...p.pricesFCFA },
      };
    }
    setPkgEdits(nextPkgs);

    const nextOpts: Record<string, number> = {};
    for (const o of workspace.options) {
      nextOpts[o.id] = o.priceFCFA;
    }
    setOptEdits(nextOpts);
  }, [workspace.packages, workspace.options]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !canEditStation) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSaveCompanyStation({
        tenantName: canEditTenantAndTariffs ? tenantName : undefined,
        ownerEmail: canEditTenantAndTariffs ? ownerEmail : undefined,
        stationName,
        stationCode,
        commune,
        phone: stationPhone,
        receiptFooter,
        defaultOpeningFloatFCFA: defaultFloat,
        appName: canEditTenantAndTariffs ? appName.trim() : undefined,
        appLogo: canEditTenantAndTariffs ? appLogo : undefined,
      });
      setFeedback('Paramètres entreprise et station enregistrés.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur sauvegarde paramètres');
    } finally {
      setBusy(false);
    }
  };

  const handleAddBay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !canEditStation || !newBayName.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onCreateBay({ name: newBayName.trim(), bayType: newBayType.trim() });
      setNewBayName('');
      setFeedback('Nouveau poste de lavage ajouté à la station.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur création poste');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBay = async (bayId: string) => {
    const patch = bayEdits[bayId];
    if (!isOnline || !canEditStation || !patch || !patch.name.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onUpdateBayConfig(bayId, { name: patch.name.trim(), bayType: patch.bayType.trim() });
      setFeedback(`Poste "${patch.name.trim()}" mis à jour.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour poste');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTariffs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !canEditTenantAndTariffs) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSaveTariffs({
        packages: workspace.packages.map((p) => ({
          id: p.id,
          durationMinutes: pkgEdits[p.id]?.durationMinutes ?? p.durationMinutes,
          commissionRatePercent: pkgEdits[p.id]?.commissionRatePercent ?? p.commissionRatePercent,
          pricesFCFA: pkgEdits[p.id]?.pricesFCFA ?? p.pricesFCFA,
        })),
        options: workspace.options.map((o) => ({
          id: o.id,
          priceFCFA: optEdits[o.id] ?? o.priceFCFA,
        })),
      });
      setFeedback('Grille tarifaire FCFA et taux de commissions mis à jour.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour tarifs');
    } finally {
      setBusy(false);
    }
  };

  const handleReceiptFormatChange = (fmt: ReceiptFormat) => {
    setDefaultReceiptFmt(fmt);
    localStorage.setItem(RECEIPT_PREF_KEY, fmt);
    setFeedback('Format d’impression par défaut mis à jour pour ce terminal.');
  };

  const handleResetDemo = async () => {
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onResetDemo();
      setConfirmReset(false);
      setFeedback('Environnement réinitialisé aux valeurs de démonstration.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réinitialisation');
    } finally {
      setBusy(false);
    }
  };

  const SUB_ACTION_LABELS: Record<SubscriptionAction, string> = {
    new: 'Demande d\u2019abonnement',
    renew: 'Renouvellement',
    upgrade: 'Changement d\u2019offre',
  };

  const handleSubscriptionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSubmitSubscriptionRequest(subAction, {
        planCode: subPlan,
        amountFCFA: subAmount,
        periodLabel: subPeriod,
        reference: subRef.trim(),
      });
      setSubRef('');
      setSubOpen(false);
      setFeedback(
        `${SUB_ACTION_LABELS[subAction]} transmise au SuperAdmin : en attente d\u2019approbation.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur demande d\u2019abonnement');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Paramètres · {activeStation?.name ?? 'Station'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configuration station, postes de lavage, tarifs FCFA et synchronisation PWA
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#101622] erp-surface-sub">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSection(s.id);
                  setFeedback('');
                  setErrorMsg('');
                }}
                className={`relative min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="settings-section-tab"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#182234] border border-cyan-500/35 shadow-sm"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                <span className="relative z-10">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs font-medium text-amber-600 dark:text-amber-400 flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>
            Mode hors-ligne : les modifications de configuration serveur sont désactivées jusqu’au retour réseau.
          </span>
        </div>
      )}

      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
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

      {/* SECTION 1: COMPANY & STATION */}
      {section === 'company' && (
        <motion.div
          key="settings-company"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5"
        >
          <form
            onSubmit={handleSaveCompany}
            className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Identité Entreprise & Station active
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Informations imprimées sur les tickets de lavage et journaux Z
                </p>
              </div>
              {!canEditStation && (
                <span className="text-xs text-amber-500 font-medium">
                  Lecture seule (profil Caissier)
                </span>
              )}
            </div>

            {/* Marque blanche : logo & nom de l'application du propriétaire */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0B0F17]/60 p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row gap-5">
                <div className="flex flex-col items-center gap-2.5 shrink-0">
                  <motion.div
                    whileHover={canEditTenantAndTariffs ? { scale: 1.02 } : undefined}
                    whileTap={BUTTON_TAP}
                    onClick={() => canEditTenantAndTariffs && logoInputRef.current?.click()}
                    onDragOver={(e) => {
                      if (canEditTenantAndTariffs) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      if (!canEditTenantAndTariffs) return;
                      e.preventDefault();
                      void handleLogoFile(e.dataTransfer.files?.[0]);
                    }}
                    className={`brand-conic-frame w-[120px] h-[120px] rounded-[22px] ${
                      canEditTenantAndTariffs ? 'cursor-pointer' : 'opacity-70'
                    }`}
                    title={canEditTenantAndTariffs ? 'Cliquer ou déposer une image' : undefined}
                  >
                    <div className="brand-conic-inner rounded-[20px] bg-white overflow-hidden flex items-center justify-center">
                      <img
                        src={appLogo || DEFAULT_APP_LOGO}
                        alt="Logo de l’application"
                        className="w-full h-full object-contain p-1.5"
                      />
                    </div>
                  </motion.div>
                  {canEditTenantAndTariffs && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        disabled={busy || logoBusy || !isOnline}
                        className="min-h-[32px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {logoBusy ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>Charger une image</span>
                      </button>
                      {(appLogo || workspace.tenant.appLogo) && (
                        <button
                          type="button"
                          onClick={() => setAppLogo('')}
                          disabled={busy || !isOnline}
                          title="Revenir au logo officiel WashPilot"
                          className="min-h-[32px] w-9 rounded-xl erp-surface-sub text-slate-500 hover:text-rose-500 disabled:opacity-45 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <input
                        ref={logoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        onChange={(e) => {
                          void handleLogoFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center">
                    PNG · JPEG · 256×256 conseillé
                  </p>
                </div>

                <div className="flex-1 space-y-3 min-w-0">
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Nom de l’application (marque affichée)
                    </label>
                    <div className="relative">
                      <ImageIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        disabled={!canEditTenantAndTariffs}
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        placeholder="WashPilot (marque standard)"
                        className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub pl-10 pr-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Habillez l’application à vos couleurs : le logo et le nom choisis remplacent la
                    marque officielle <strong className="text-slate-700 dark:text-slate-200">WashPilot</strong> dans
                    le menu, l’en-tête et les exports. Laissez vide pour conserver la marque standard.
                  </p>
                  {(Boolean(appName.trim()) || Boolean(appLogo)) && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 border border-emerald-500/35 px-2.5 py-1">
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Personnalisation en cours d’édition
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Raison sociale entreprise
                </label>
                <input
                  type="text"
                  disabled={!canEditTenantAndTariffs}
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Email direction
                </label>
                <input
                  type="email"
                  disabled={!canEditTenantAndTariffs}
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Nom de la station active
                </label>
                <input
                  type="text"
                  disabled={!canEditStation}
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Code station
                </label>
                <input
                  type="text"
                  disabled={!canEditStation}
                  value={stationCode}
                  onChange={(e) => setStationCode(e.target.value.toUpperCase())}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white disabled:opacity-60"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Commune / Quartier
                </label>
                <input
                  type="text"
                  disabled={!canEditStation}
                  value={commune}
                  onChange={(e) => setCommune(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Téléphone comptoir station
                </label>
                <input
                  type="tel"
                  disabled={!canEditStation}
                  value={stationPhone}
                  onChange={(e) => setStationPhone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Fond de caisse conseillé (FCFA)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!canEditStation}
                  value={defaultFloat}
                  onChange={(e) => setDefaultFloat(Math.max(0, Math.round(Number(e.target.value))))}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Mention pied de reçu client
                </label>
                <input
                  type="text"
                  disabled={!canEditStation}
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={busy || !isOnline || !canEditStation}
                className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Enregistrer les informations</span>
              </motion.button>
            </div>
          </form>

          <div className="lg:col-span-12">
            <RBACPanel sessionCtx={sessionCtx} isOwner={canEditTenantAndTariffs} />
          </div>

          <section className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-cyan-500" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Abonnement SaaS actif
              </h3>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">Offre</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {workspace.plan.name}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">Tarif mensuel</span>
                <span className="font-mono tabular-nums font-semibold text-cyan-600 dark:text-cyan-400">
                  {formatFCFA(workspace.plan.monthlyPriceFCFA)}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">Stations utilisées</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {workspace.stations.length} / {workspace.plan.entitlements.maxStations}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">Utilisateurs max</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {workspace.plan.entitlements.maxUsers}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">Analytique multi-sites</span>
                <span
                  className={
                    workspace.plan.entitlements.allowCrossStationAnalytics
                      ? 'text-emerald-500 font-medium'
                      : 'text-slate-400'
                  }
                >
                  {workspace.plan.entitlements.allowCrossStationAnalytics ? 'Inclus' : 'Non inclus'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-slate-400">CRM Fidélité 10e lavage</span>
                <span
                  className={
                    workspace.plan.entitlements.allowLoyaltyCRM
                      ? 'text-emerald-500 font-medium'
                      : 'text-slate-400'
                  }
                >
                  {workspace.plan.entitlements.allowLoyaltyCRM ? 'Inclus' : 'Non inclus'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-500 dark:text-slate-400">Échéance</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">
                  {new Date(workspace.tenant.subscriptionEndsAt).toLocaleDateString('fr-FR')}
                </span>
              </div>
            </div>
            {!subOpen ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isOnline || !canEditTenantAndTariffs}
                  onClick={() => {
                    setSubAction('renew');
                    setSubPlan(workspace.plan.code);
                    setSubAmount(workspace.plan.monthlyPriceFCFA);
                    setSubOpen(true);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                >
                  Demander un renouvellement
                </button>
                <button
                  type="button"
                  disabled={!isOnline || !canEditTenantAndTariffs}
                  onClick={() => {
                    setSubAction('upgrade');
                    setSubOpen(true);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub hover:bg-slate-100 disabled:opacity-45 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Changer d’offre
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubscriptionRequest} className="space-y-2.5 pt-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  {SUB_ACTION_LABELS[subAction]} — paiement espèces / virement agence
                </div>
                <select
                  value={subPlan}
                  onChange={(e) => {
                    const code = e.target.value as PlanCode;
                    setSubPlan(code);
                    if (code === workspace.plan.code) setSubAmount(workspace.plan.monthlyPriceFCFA);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PRO">PRO</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={subAmount}
                    onChange={(e) => setSubAmount(Math.max(0, Math.round(Number(e.target.value))))}
                    className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                    required
                  />
                  <input
                    type="text"
                    value={subPeriod}
                    onChange={(e) => setSubPeriod(e.target.value)}
                    placeholder="Période (ex: 1 mois)"
                    className="min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <input
                  type="text"
                  value={subRef}
                  onChange={(e) => setSubRef(e.target.value)}
                  placeholder="Référence bordereau / reçu"
                  className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs font-mono text-slate-900 dark:text-white"
                  required
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSubOpen(false)}
                    className="flex-1 min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Annuler
                  </button>
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={busy || !isOnline}
                    className="flex-1 min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer"
                  >
                    Transmettre au SuperAdmin
                  </motion.button>
                </div>
              </form>
            )}
          </section>
        </motion.div>
      )}

      {/* SECTION 2: BAYS MANAGEMENT */}
      {section === 'bays' && (
        <motion.div
          key="settings-bays"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
          className="space-y-5"
        >
          <form
            onSubmit={handleAddBay}
            className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Nom du nouveau poste ({activeStation?.name})
              </label>
              <input
                type="text"
                disabled={!canEditStation}
                value={newBayName}
                onChange={(e) => setNewBayName(e.target.value)}
                placeholder="Ex: Baie 5"
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
                required
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Équipement / Spécialité
              </label>
              <input
                type="text"
                disabled={!canEditStation}
                value={newBayType}
                onChange={(e) => setNewBayType(e.target.value)}
                placeholder="Ex: Haute Pression & Mousse"
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-3">
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={busy || !isOnline || !canEditStation || !newBayName.trim()}
                className="w-full min-h-[42px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Ajouter la baie</span>
              </motion.button>
            </div>
          </form>

          <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">
              Postes configurés sur {activeStation?.name} ({workspace.bays.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {workspace.bays.map((bay) => {
                const edit = bayEdits[bay.id] ?? { name: bay.name, bayType: bay.bayType };
                return (
                  <div
                    key={bay.id}
                    className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        disabled={!canEditStation}
                        value={edit.name}
                        onChange={(e) =>
                          setBayEdits((prev) => ({
                            ...prev,
                            [bay.id]: { ...edit, name: e.target.value },
                          }))
                        }
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-medium text-slate-900 dark:text-white disabled:opacity-60"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        disabled={!canEditStation}
                        value={edit.bayType}
                        onChange={(e) =>
                          setBayEdits((prev) => ({
                            ...prev,
                            [bay.id]: { ...edit, bayType: e.target.value },
                          }))
                        }
                        className="w-full min-h-[40px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-700 dark:text-slate-300 disabled:opacity-60"
                      />
                    </div>
                    <div className="sm:col-span-2 text-xs font-medium">
                      <span
                        className={
                          bay.status === 'LIBRE'
                            ? 'text-emerald-500'
                            : bay.status === 'OCCUPEE'
                              ? 'text-amber-500'
                              : 'text-rose-500'
                        }
                      >
                        {bay.status === 'LIBRE'
                          ? 'Libre'
                          : bay.status === 'OCCUPEE'
                            ? 'Occupée'
                            : 'Maintenance'}
                      </span>
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <motion.button
                        whileTap={BUTTON_TAP}
                        type="button"
                        disabled={busy || !isOnline || !canEditStation}
                        onClick={() => handleSaveBay(bay.id)}
                        className="min-h-[38px] px-3.5 rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-cyan-500 cursor-pointer"
                      >
                        Enregistrer
                      </motion.button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </motion.div>
      )}

      {/* SECTION 3: TARIFFS & COMMISSIONS */}
      {section === 'tariffs' && (
        <motion.form
          key="settings-tariffs"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
          onSubmit={handleSaveTariffs}
          className="space-y-5"
        >
          <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Grille tarifaire FCFA & commissions laveurs
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Appliquée immédiatement aux prochains tickets créés sur les stations de l’entreprise
                </p>
              </div>
              {!canEditTenantAndTariffs && (
                <span className="text-xs text-amber-500 font-medium">
                  Modification réservée au Gérant Entreprise
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-3 font-medium">Formule</th>
                    <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">Durée (min)</th>
                    <th className="py-2.5 px-2 text-right font-medium whitespace-nowrap">Comm. (%)</th>
                    {CATEGORIES.map((cat) => (
                      <th key={cat} className="py-2.5 px-2 text-right font-medium whitespace-nowrap">
                        {VEHICLE_CATEGORY_LABELS[cat]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {workspace.packages.map((pkg) => {
                    const edit = pkgEdits[pkg.id] ?? {
                      durationMinutes: pkg.durationMinutes,
                      commissionRatePercent: pkg.commissionRatePercent,
                      pricesFCFA: pkg.pricesFCFA,
                    };
                    return (
                      <tr key={pkg.id}>
                        <td className="py-3 pr-3 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                          {pkg.name}
                        </td>
                        <td className="py-3 px-2 text-right">
                          <input
                            type="number"
                            min={5}
                            max={240}
                            disabled={!canEditTenantAndTariffs}
                            value={edit.durationMinutes}
                            onChange={(e) =>
                              setPkgEdits((prev) => ({
                                ...prev,
                                [pkg.id]: {
                                  ...edit,
                                  durationMinutes: Math.max(5, Math.round(Number(e.target.value))),
                                },
                              }))
                            }
                            className="w-16 min-h-[36px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2 text-right font-mono tabular-nums text-slate-900 dark:text-white disabled:opacity-60"
                          />
                        </td>
                        <td className="py-3 px-2 text-right">
                          <input
                            type="number"
                            min={0}
                            max={80}
                            disabled={!canEditTenantAndTariffs}
                            value={edit.commissionRatePercent}
                            onChange={(e) =>
                              setPkgEdits((prev) => ({
                                ...prev,
                                [pkg.id]: {
                                  ...edit,
                                  commissionRatePercent: Math.max(
                                    0,
                                    Math.min(80, Math.round(Number(e.target.value)))
                                  ),
                                },
                              }))
                            }
                            className="w-16 min-h-[36px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2 text-right font-mono tabular-nums text-emerald-500 font-semibold disabled:opacity-60"
                          />
                        </td>
                        {CATEGORIES.map((cat) => (
                          <td key={cat} className="py-3 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={500}
                              disabled={!canEditTenantAndTariffs}
                              value={edit.pricesFCFA[cat]}
                              onChange={(e) =>
                                setPkgEdits((prev) => ({
                                  ...prev,
                                  [pkg.id]: {
                                    ...edit,
                                    pricesFCFA: {
                                      ...edit.pricesFCFA,
                                      [cat]: Math.max(0, Math.round(Number(e.target.value))),
                                    },
                                  },
                                }))
                              }
                              className="w-24 min-h-[36px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2 text-right font-mono tabular-nums text-slate-900 dark:text-white disabled:opacity-60"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Options supplémentaires (FCFA)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {workspace.options.map((opt) => (
                <div
                  key={opt.id}
                  className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3.5 space-y-2"
                >
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                    {opt.name}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={250}
                    disabled={!canEditTenantAndTariffs}
                    value={optEdits[opt.id] ?? opt.priceFCFA}
                    onChange={(e) =>
                      setOptEdits((prev) => ({
                        ...prev,
                        [opt.id]: Math.max(0, Math.round(Number(e.target.value))),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white disabled:opacity-60"
                  />
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={busy || !isOnline || !canEditTenantAndTariffs}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Publier la grille tarifaire</span>
              </motion.button>
            </div>
          </section>
        </motion.form>
      )}

      {/* SECTION 4: PREFERENCES, PWA & MAINTENANCE */}
      {section === 'preferences' && (
        <motion.div
          key="settings-prefs"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
        >
          <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Apparence & Impression comptoir
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Préférences locales de ce poste de caisse ou mobile
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 dark:border-white/[0.06]">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Thème de l’interface
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Mode sombre activé par défaut pour réduire la fatigue visuelle en caisse
                </div>
              </div>
              <motion.button
                whileTap={BUTTON_TAP}
                type="button"
                onClick={onToggleDark}
                className="min-h-[42px] px-4 rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer shrink-0"
              >
                {isDark ? (
                  <>
                    <Moon className="w-4 h-4 text-cyan-400" />
                    <span>Mode sombre</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Mode clair</span>
                  </>
                )}
              </motion.button>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Format d’export reçu par défaut
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'thermal-80', label: 'Thermique 80mm' },
                    { id: 'thermal-58', label: 'Thermique 58mm' },
                    { id: 'a4-pdf', label: 'PDF Client A4' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleReceiptFormatChange(fmt.id)}
                    className={`min-h-[40px] rounded-xl text-xs font-medium transition-colors cursor-pointer px-2 ${
                      defaultReceiptFmt === fmt.id
                        ? 'bg-cyan-500/15 border border-cyan-500 text-cyan-600 dark:text-cyan-300'
                        : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-500" />
                  <span>Synchronisation PWA & IndexedDB</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  File locale des encaissements espèces hors-ligne
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${
                  isOnline ? 'text-emerald-500' : 'text-amber-500'
                }`}
              >
                {isOnline ? 'En ligne' : 'Hors-ligne'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">En attente</div>
                <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-500">
                  {offlinePendingCount}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Conflits</div>
                <div className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-500">
                  {offlineConflictCount}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Traités</div>
                <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-500">
                  {offlineSyncedCount}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <motion.button
                whileTap={BUTTON_TAP}
                type="button"
                disabled={!isOnline || offlinePendingCount === 0 || offlineSyncing}
                onClick={() => onSyncOfflineQueue()}
                className="flex-1 min-h-[42px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${offlineSyncing ? 'animate-spin' : ''}`} />
                <span>Synchroniser la file</span>
              </motion.button>
              <button
                type="button"
                disabled={offlineSyncedCount === 0}
                onClick={() => onClearSyncedOfflineQueue()}
                className="min-h-[42px] px-4 rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Vider traités
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Réinitialisation environnement de démonstration
              </div>
              {!confirmReset ? (
                <button
                  type="button"
                  disabled={!isOnline || busy}
                  onClick={() => setConfirmReset(true)}
                  className="min-h-[40px] px-4 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-medium text-rose-500 hover:bg-rose-500/20 disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser les données démo</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!isOnline || busy}
                    onClick={handleResetDemo}
                    className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Confirmer la réinitialisation
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[40px] px-3 rounded-xl erp-surface-sub text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              )}
            </div>
          </section>
        </motion.div>
      )}

      {/* SECTION 5: CÔTE D'IVOIRE SMS GATEWAY */}
      {section === 'catalog' && (
        <CatalogPanel sessionCtx={sessionCtx} canEdit={canEditTenantAndTariffs} />
      )}

      {section === 'sms' && (
        <SmsGatewaySettingsPanel
          workspace={workspace}
          actorRole={actorRole}
          onSaveSmsConfig={onSaveSmsConfig}
          onSendSms={onSendSms}
        />
      )}
    </div>
  );
};
