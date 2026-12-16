import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  MODAL_BACKDROP,
  MODAL_PANEL,
} from '../lib/motion.ts';
import {
  formatFCFA,
  VEHICLE_CATEGORY_LABELS,
  type VehicleCategory,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface NewTicketModalProps {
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

export const NewTicketModal: React.FC<NewTicketModalProps> = ({
  workspace,
  defaultBayId,
  defaultPackageId,
  onClose,
  onSubmit,
}) => {
  const isOnline = useOnlineStatus();
  const idempotencyKey = useMemo(() => generateIdempotencyKey('ord'), []);
  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const availableWashers = workspace.washers.filter((w) => w.status !== 'REPOS');

  const [licensePlate, setLicensePlate] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [category, setCategory] = useState<VehicleCategory>('SUV_4X4');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('+225 ');
  const [packageId, setPackageId] = useState(
    defaultPackageId || workspace.packages[1]?.id || workspace.packages[0]?.id || ''
  );
  const [extraOptionIds, setExtraOptionIds] = useState<string[]>([]);
  const [bayId, setBayId] = useState<string>(defaultBayId || freeBays[0]?.id || '');
  const [washerId, setWasherId] = useState<string>(availableWashers[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loyaltyMatch = useMemo(() => {
    if (!workspace.plan.entitlements.allowLoyaltyCRM) return undefined;
    const clean = licensePlate.trim().toUpperCase();
    if (!clean) return undefined;
    return workspace.customers.find((c) => c.licensePlate === clean);
  }, [licensePlate, workspace.customers, workspace.plan.entitlements.allowLoyaltyCRM]);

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

  const selectedPackage =
    workspace.packages.find((p) => p.id === packageId) ?? workspace.packages[0];
  const basePrice = selectedPackage ? selectedPackage.pricesFCFA[category] : 0;
  const optionsPrice = workspace.options
    .filter((o) => extraOptionIds.includes(o.id))
    .reduce((s, o) => s + o.priceFCFA, 0);
  const isLoyaltyFree = Boolean(
    loyaltyMatch && loyaltyMatch.washCount > 0 && loyaltyMatch.washCount % 10 === 9
  );
  const totalPrice = Math.max(0, (isLoyaltyFree ? 0 : basePrice) + optionsPrice);

  const toggleOption = (id: string) => {
    setExtraOptionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setError('Connexion réseau perdue : création de commande bloquée pour éviter les doublons.');
      return;
    }
    if (!licensePlate.trim()) {
      setError('Veuillez saisir la plaque d’immatriculation.');
      return;
    }
    if (clientPhone.trim() && clientPhone.trim() !== '+225' && !/^(?:\+?225|00225)?(?:01|05|07)\d{8}$/.test(clientPhone.replace(/[\s().-]/g, ''))) {
      setError('Numéro mobile CI invalide : 10 chiffres, préfixes 01, 05 ou 07.'); return;
    }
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
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Nouvelle commande · {workspace.stations.find((s) => s.id === workspace.activeStationId)?.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Calcul autoritatif serveur · Idempotence active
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

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {!isOnline && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs text-amber-500 font-medium flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Hors-ligne : veuillez patienter jusqu’au retour de la connexion avant d’enregistrer.</span>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-500 font-medium">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Plaque d’immatriculation *
              </label>
              <input
                type="text"
                value={licensePlate}
                onChange={(e) => handlePlateChange(e.target.value)}
                placeholder="Ex: AA-482-CI"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Marque & Modèle
              </label>
              <input
                type="text"
                value={vehicleModel}
                onChange={(e) => setVehicleModel(e.target.value)}
                placeholder="Ex: Toyota RAV4"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {loyaltyMatch && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 shadow-[0_8px_20px_-8px_rgba(6,182,212,0.35)] px-4 py-3 text-xs">
              <div className="flex items-center gap-2.5 text-cyan-700 dark:text-cyan-300">
                <Award className="w-4 h-4 shrink-0" />
                <span>
                  Client fidèle : <strong>{loyaltyMatch.clientName}</strong> ({loyaltyMatch.washCount} passages)
                </span>
              </div>
              <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-300 shrink-0">
                {isLoyaltyFree ? '10e lavage offert' : `${loyaltyMatch.washCount % 10}/10`}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Gabarit du véhicule
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {CATEGORIES.map((cat) => (
                <motion.button
                  key={cat}
                  type="button"
                  whileHover={{ scale: 1.03, y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    category === cat
                      ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.4)]'
                      : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {VEHICLE_CATEGORY_LABELS[cat]}
                </motion.button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Formule de lavage
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {workspace.packages.map((pkg) => {
                const selected = pkg.id === packageId;
                return (
                  <motion.button
                    key={pkg.id}
                    type="button"
                    whileHover={{ scale: 1.015, y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setPackageId(pkg.id)}
                    className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer ${
                      selected
                        ? 'bg-cyan-500/12 border-cyan-500 shadow-[0_10px_24px_-8px_rgba(6,182,212,0.45)]'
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
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {pkg.durationMinutes} min · {pkg.description}
                    </p>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Options supplémentaires
            </label>
            <div className="flex flex-wrap gap-2">
              {workspace.options.map((opt) => {
                const active = extraOptionIds.includes(opt.id);
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => toggleOption(opt.id)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300 shadow-[0_6px_14px_-4px_rgba(6,182,212,0.35)]'
                        : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.name} · +{formatFCFA(opt.priceFCFA)}
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Nom du client
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex: M. Konan"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Téléphone (+225)
              </label>
              <input
                type="tel"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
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
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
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
                    {w.fullName} ({w.status === 'DISPONIBLE' ? 'Disponible' : 'En poste'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Total estimé (Espèces uniquement)
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(totalPrice)}
              </div>
            </div>

            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={submitting || !isOnline}
              className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-sm erp-cta-cyan whitespace-nowrap cursor-pointer"
            >
              {submitting
                ? 'Enregistrement...'
                : bayId
                  ? 'Démarrer le lavage'
                  : 'Ajouter à la file'}
            </motion.button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};
