import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CarFront, Plus, RefreshCw, Search, Users } from 'lucide-react';
import { EASE_OUT_EXPO } from '../lib/motion.ts';
import { BUTTON_TAP } from '../lib/motion.ts';
import {
  createCustomer,
  createVehicle,
  listCustomers,
  listVehicleCategories,
  listVehicles,
  type SessionContext,
} from '../lib/api.ts';
import { formatFCFA, VEHICLE_CATEGORY_LABELS, type BusinessVehicleCategory, type Customer, type Vehicle, type VehicleCategory } from '../types/erp.ts';

/**
 * Répertoire CRM métier : clients (`customers`), véhicules (`vehicles`) et
 * catégories (`vehicle_categories`) lus depuis l'API Go canonique.
 * Owner peut créer un client et rattacher un véhicule.
 */
export const CrmDirectoryPanel: React.FC<{ sessionCtx: SessionContext; canEdit: boolean }> = ({
  sessionCtx,
  canEdit,
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [categories, setCategories] = useState<BusinessVehicleCategory[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [categorySlug, setCategorySlug] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [c, v, cats] = await Promise.all([
        listCustomers(sessionCtx),
        listVehicles(sessionCtx),
        listVehicleCategories(sessionCtx),
      ]);
      setCustomers(c);
      setVehicles(v);
      setCategories(cats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement CRM');
    } finally {
      setLoading(false);
    }
  }, [sessionCtx]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.vehiclePlate ?? '').toLowerCase().includes(q)
    );
  }, [customers, query]);

  const vehicleCount = (customerId: string) =>
    vehicles.filter((v) => v.customerId === customerId).length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await createCustomer(sessionCtx, {
        name: name.trim(),
        phone: phone.trim(),
        vehiclePlate: plate.trim().toUpperCase() || undefined,
        vehicleModel: model.trim() || undefined,
      });
      // Rattacher un véhicule structuré si plaque saisie
      if (plate.trim() && model.trim()) {
        const cat = categories.find((c) => c.slug === categorySlug || c.name === categorySlug);
        await createVehicle(sessionCtx, {
          customerId: res.id,
          licensePlate: plate.trim().toUpperCase(),
          model: model.trim(),
          categoryId: cat?.id,
        }).catch(() => undefined);
      }
      setFeedback('Client enregistré dans le CRM.');
      setName(''); setPhone(''); setPlate(''); setModel(''); setCategorySlug('');
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT_EXPO } }}
      className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-500" /> Répertoire clients CRM
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Fiches entreprise (`customers`) et véhicules rattachés (`vehicles`)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Recharger le CRM"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-300 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {canEdit && (
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="min-h-[40px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Nouveau client
            </motion.button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-2.5 text-xs font-medium text-rose-500">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          {feedback}
        </div>
      )}

      {showForm && canEdit && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom du client *" required
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Téléphone (+225...) *" required
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white" />
          <input value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="Plaque (ex: AA-482-CI)"
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white" />
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Modèle (ex: Toyota RAV4)"
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white" />
          <select value={categorySlug} onChange={(e) => setCategorySlug(e.target.value)}
            className="min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white sm:col-span-2">
            <option value="">Catégorie du véhicule (facultatif)</option>
            {categories.filter((c) => c.isActive).map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
          <button type="submit" disabled={busy}
            className="sm:col-span-2 min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-sm font-semibold erp-cta-cyan cursor-pointer">
            {busy ? 'Enregistrement…' : 'Enregistrer le client'}
          </button>
        </form>
      )}

      <div className="relative w-full sm:w-72">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom, téléphone ou plaque..."
          className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-10 pr-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500" />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
              <th className="py-3 pr-4 font-medium">Client</th>
              <th className="py-3 pr-4 font-medium">Plaque</th>
              <th className="py-3 pr-4 font-medium">Véhicule</th>
              <th className="py-3 pr-4 font-medium">Véhicules CRM</th>
              <th className="py-3 text-right font-medium">Cumul FCFA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03] transition-colors">
                <td className="py-3.5 pr-4">
                  <div className="font-medium text-slate-900 dark:text-white">{c.name}</div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{c.phone}</div>
                </td>
                <td className="py-3.5 pr-4 font-mono text-slate-700 dark:text-slate-200">{c.vehiclePlate || '—'}</td>
                <td className="py-3.5 pr-4 text-slate-600 dark:text-slate-300">
                  {c.vehicleModel || '—'}
                  {c.category ? ` · ${VEHICLE_CATEGORY_LABELS[c.category as VehicleCategory] ?? c.category}` : ''}
                </td>
                <td className="py-3.5 pr-4">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                    <CarFront className="w-3.5 h-3.5 text-cyan-500" /> {vehicleCount(c.id)}
                  </span>
                </td>
                <td className="py-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {formatFCFA(c.totalSpentFCFA)}
                </td>
              </tr>
            ))}
            {!loading && filtered.length === 0 && (
              <tr><td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">Aucun client CRM.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </motion.section>
  );
};
