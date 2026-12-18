import { useMemo, useState } from 'react';
import type React from 'react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../../lib/api.ts';
import type { VehicleCategory } from '../../types/erp.ts';
import type { OrderModalProps } from './orderTypes.ts';

export function useOrderForm({ workspace, defaultBayId, defaultPackageId, onClose, onSubmit }: OrderModalProps) {
  const isOnline = useOnlineStatus();
  const idempotencyKey = useMemo(() => generateIdempotencyKey('ord'), []);
  const freeBays = workspace.bays.filter((b) => b.status === 'LIBRE');
  const availableWashers = workspace.washers.filter((w) => w.status === 'DISPONIBLE');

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
    if (washerId && !bayId) {
      setError('Choisissez une baie avant d’affecter un laveur.');
      return;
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
  return {
    isOnline, freeBays, availableWashers, licensePlate, vehicleModel, category, clientName,
    clientPhone, packageId, extraOptionIds, bayId, washerId, submitting, error, loyaltyMatch,
    isLoyaltyFree, totalPrice, handlePlateChange, setVehicleModel, setCategory, setPackageId,
    toggleOption, setClientName, setClientPhone, setBayId, setWasherId, handleSubmit,
  };
}
