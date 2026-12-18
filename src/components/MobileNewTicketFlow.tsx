import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle, ChevronRight, Clock, MapPin, Plus, User, Car, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import { BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL, SPRING_MODAL } from '../lib/motion.ts';
import { formatFCFA, type VehicleCategory, type WorkspaceSnapshot, VEHICLE_CATEGORY_LABELS } from '../types/erp.ts';

const STEPS: Array<{ id: string; label: string }> = [
  { id: 'client', label: 'Client' },
  { id: 'vehicule', label: 'Véhicule' },
  { id: 'prestations', label: 'Prestations' },
  { id: 'equipe', label: 'Équipe' },
  { id: 'confirmation', label: 'Confirmation' },
];

interface MobileNewTicketFlowProps {
  workspace: WorkspaceSnapshot;
  defaultBayId?: string;
  defaultPackageId?: string;
  onClose: () => void;
  onSubmit: (
    payload: {
      licensePlate: string;
      vehicleModel: string;
      category: VehicleCategory;
      clientName: string;
      clientPhone: string;
      packageId: string;
      extraOptionIds: string[];
      bayId?: string;
      washerId?: string;
    },
    idempotencyKey: string
  ) => Promise<void>;
}

const CATEGORIES: VehicleCategory[] = ['BERLINE', 'SUV_4X4', 'PICKUP', 'MOTO', 'MINICAR'];

export function MobileNewTicketFlow({
  workspace,
  defaultBayId,
  defaultPackageId,
  onClose,
  onSubmit,
}: MobileNewTicketFlowProps) {
  const isOnline = useOnlineStatus();
  const idempotencyKey = useMemo(() => generateIdempotencyKey('ord'), []);
  const [stepIndex, setStepIndex] = useState(0);
  const [licensePlate, setLicensePlate] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [category, setCategory] = useState<VehicleCategory>('BERLINE');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('+225 ');
  const [packageId, setPackageId] = useState(defaultPackageId || workspace.packages[0]?.id || '');
  const [extraOptionIds, setExtraOptionIds] = useState<string[]>([]);
  const [bayId, setBayId] = useState(defaultBayId || '');
  const [washerId, setWasherId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const step = STEPS[stepIndex];
  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const availableWashers = workspace.washers.filter((w) => w.status === 'DISPONIBLE');
  const selectedPackage = workspace.packages.find((p) => p.id === packageId) ?? workspace.packages[0];
  const basePrice = selectedPackage ? selectedPackage.pricesFCFA[category] : 0;
  const optionsPrice = workspace.options
    .filter((o) => extraOptionIds.includes(o.id))
    .reduce((s, o) => s + o.priceFCFA, 0);
  const totalPrice = basePrice + optionsPrice;

  const loyaltyMatch = workspace.customers.find((c) => c.licensePlate === licensePlate.trim().toUpperCase());

  const nextStep = () => {
    if (stepIndex < STEPS.length - 1) setStepIndex((i) => i + 1);
  };
  const prevStep = () => {
    if (stepIndex > 0) setStepIndex((i) => i - 1);
  };

  const canProceed = useCallback(() => {
    switch (step.id) {
      case 'client':
        return clientName.trim().length > 0 && clientPhone.trim().length > 0;
      case 'vehicule':
        return licensePlate.trim().length > 0 && vehicleModel.trim().length > 0;
      case 'prestations':
        return !!packageId;
      case 'equipe':
        return true;
      default:
        return true;
    }
  }, [step.id, clientName, clientPhone, licensePlate, vehicleModel, packageId]);

  const handlePlateChange = (val: string) => {
    const upper = val.toUpperCase();
    setLicensePlate(upper);
    const found = workspace.customers.find((c) => c.licensePlate === upper.trim());
    if (found) {
      setVehicleModel(found.vehicleModel);
      setCategory(found.category);
      setClientName(found.clientName);
      setClientPhone(found.clientPhone);
    }
  };

  const toggleOption = (id: string) => {
    setExtraOptionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setError('Connexion réseau perdue : création bloquée.');
      return;
    }
    if (!licensePlate.trim()) {
      setError('Plaque d’immatriculation requise.');
      return;
    }
    const phone = clientPhone.replace(/[\s().-]/g, '');
    if (phone && phone !== '+225' && !/^(?:\+?225|00225)?(?:01|05|07)\d{8}$/.test(phone)) {
      setError('Numéro mobile CI invalide : 10 chiffres, préfixes 01, 05 ou 07.');
      return;
    }
    if (washerId && !bayId) { setError('Choisissez une baie avant d’affecter un laveur.'); return; }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit(
        {
          licensePlate: licensePlate.trim().toUpperCase(),
          vehicleModel: vehicleModel.trim() || 'Véhicule',
          category,
          clientName: clientName.trim() || 'Client Passage',
          clientPhone: clientPhone.trim() || '+225',
          packageId,
          extraOptionIds,
          bayId: bayId || undefined,
          washerId: washerId || undefined,
        },
        idempotencyKey
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la création.');
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = ((stepIndex) / (STEPS.length - 1)) * 100;

  return (
    <motion.div
      variants={MODAL_BACKDROP}
      initial="initial"
      animate="animate"
      exit="exit"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
    >
      <motion.div
        variants={MODAL_PANEL}
        initial="initial"
        animate="animate"
        exit="exit"
        className="w-full sm:max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Nouvelle commande
            </h2>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {workspace.stations.find((s) => s.id === workspace.activeStationId)?.name}
            </p>
          </div>
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        {/* Progress */}
        <div className="px-4 sm:px-6 py-2">
          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 mb-1">
            <span>Étape {stepIndex + 1} / {STEPS.length}</span>
            <span>{step.label}</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              className="h-full bg-cyan-500 rounded-full"
            />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 space-y-4">
          {!isOnline && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-500 font-medium flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Hors-ligne : opération bloquée.</span>
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-500 font-medium">
              {error}
            </div>
          )}

          {step.id === 'client' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Nom du client *
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Ex: M. Konan"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Téléphone (+225) *
                </label>
                <input
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white"
                  required
                />
              </div>
              {loyaltyMatch && (
                <div className="flex items-center gap-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 px-3 py-2">
                  <User className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium text-cyan-700 dark:text-cyan-300">
                      Client fidèle détecté
                    </div>
                    <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">
                      {loyaltyMatch.washCount} passages
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step.id === 'vehicule' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Plaque d’immatriculation *
                </label>
                <input
                  type="text"
                  value={licensePlate}
                  onChange={(e) => handlePlateChange(e.target.value)}
                  placeholder="Ex: AA-482-CI"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono uppercase text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Marque & Modèle *
                </label>
                <input
                  type="text"
                  value={vehicleModel}
                  onChange={(e) => setVehicleModel(e.target.value)}
                  placeholder="Ex: Toyota RAV4"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Gabarit du véhicule
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <motion.button
                      key={cat}
                      type="button"
                      whileTap={BUTTON_TAP}
                      onClick={() => setCategory(cat)}
                      className={`min-h-[44px] px-1.5 py-1 rounded-xl text-[10px] font-medium border transition-colors cursor-pointer ${
                        category === cat
                          ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {VEHICLE_CATEGORY_LABELS[cat]}
                    </motion.button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step.id === 'prestations' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Formule de lavage
                </label>
                <div className="space-y-1.5">
                  {workspace.packages.map((pkg) => {
                    const selected = pkg.id === packageId;
                    return (
                      <motion.button
                        key={pkg.id}
                        type="button"
                        whileTap={BUTTON_TAP}
                        onClick={() => setPackageId(pkg.id)}
                        className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                          selected
                            ? 'bg-cyan-500/12 border-cyan-500 shadow-[0_10px_20px_-8px_rgba(6,182,212,0.35)]'
                            : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white">
                            {pkg.name}
                          </span>
                          <span className="text-xs font-mono tabular-nums font-bold text-cyan-600 dark:text-cyan-400">
                            {formatFCFA(pkg.pricesFCFA[category])}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">
                          {pkg.durationMinutes} min · {pkg.description}
                        </p>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
              {workspace.options.length > 0 && (
                <div>
                  <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-2">
                    Options supplémentaires
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {workspace.options.map((opt) => {
                      const active = extraOptionIds.includes(opt.id);
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileTap={BUTTON_TAP}
                          onClick={() => toggleOption(opt.id)}
                          className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[10px] font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-sm'
                              : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {opt.name} · +{formatFCFA(opt.priceFCFA)}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {step.id === 'equipe' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Affectation baie
                </label>
                <select
                  value={bayId}
                  onChange={(e) => setBayId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Mettre en file d’attente</option>
                  {freeBays.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} · {b.bayType} (Libre)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Laveur de la station
                </label>
                <select
                  value={washerId}
                  onChange={(e) => setWasherId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">Non assigné</option>
                  {availableWashers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName} (Disponible)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step.id === 'confirmation' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0F17] p-3">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-600 dark:text-slate-300">Client</span>
                  <span className="font-medium text-slate-900 dark:text-white">{clientName || 'Client Passage'}</span>
                </div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-600 dark:text-slate-300">Plaque</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-white uppercase">
                    {licensePlate}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-600 dark:text-slate-300">Véhicule</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {vehicleModel} · {VEHICLE_CATEGORY_LABELS[category]}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-600 dark:text-slate-300">Prestation</span>
                  <span className="font-medium text-slate-900 dark:text-white">{selectedPackage.name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">Total (espèces)</span>
                  <span className="font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                    {formatFCFA(totalPrice)}
                  </span>
                </div>
              </div>
              {bayId && (
                <div className="flex items-center gap-2 text-xs">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="text-slate-600 dark:text-slate-400">Baie : {freeBays.find((b) => b.id === bayId)?.name}</span>
                </div>
              )}
              {washerId && (
                <div className="flex items-center gap-2 text-xs">
                  <User className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="text-slate-600 dark:text-slate-400">Laveur : {availableWashers.find((w) => w.id === washerId)?.fullName}</span>
                </div>
              )}
            </div>
          )}

          {step.id !== 'confirmation' && (
            <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between gap-3">
              {stepIndex > 0 && (
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={prevStep}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200/60 dark:border-white/[0.08] bg-transparent text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  <ArrowRight className="w-3 h-3 rotate-180 mr-1.5" /> Précédent
                </motion.button>
              )}
              <motion.button
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={submitting || !isOnline || !canProceed()}
                className={`flex-1 min-h-[48px] rounded-xl text-[11px] font-semibold text-slate-950 disabled:opacity-45 whitespace-nowrap cursor-pointer ${
                  !isOnline || !canProceed()
                    ? 'bg-slate-200 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500'
                    : 'bg-cyan-500 hover:bg-cyan-400 erp-cta-cyan'
                }`}
              >
                {submitting ? 'Enregistrement...' : stepIndex === STEPS.length - 2 ? 'Confirmer' : 'Suivant'}
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </motion.button>
            </div>
          )}

          {step.id === 'confirmation' && (
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={submitting || !isOnline}
              className={`min-h-[48px] rounded-xl text-[11px] font-semibold text-slate-950 disabled:opacity-45 whitespace-nowrap cursor-pointer ${
                !isOnline ? 'bg-slate-200 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500' : 'bg-cyan-500 hover:bg-cyan-400 erp-cta-cyan'
              }`}
            >
              {submitting ? 'Enregistrement...' : 'Créer la commande'}
            </motion.button>
          )}
        </form>
      </motion.div>
    </motion.div>
  );
}
