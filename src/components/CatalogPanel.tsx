import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, RefreshCw, Tag } from 'lucide-react';
import { BUTTON_TAP, EASE_OUT_EXPO } from '../lib/motion.ts';
import {
  createService,
  createVehicleCategory,
  listServices,
  listVehicleCategories,
  updateService,
  updateVehicleCategory,
  type SessionContext,
} from '../lib/api.ts';
import type { BusinessVehicleCategory, Service } from '../types/erp.ts';

/**
 * Catalogue métier : catégories de véhicules (`vehicle_categories`) et
 * prestations (`services`) reliées à l'API Go canonique (migration 007).
 */
export const CatalogPanel: React.FC<{ sessionCtx: SessionContext; canEdit: boolean }> = ({
  sessionCtx,
  canEdit,
}) => {
  const [categories, setCategories] = useState<BusinessVehicleCategory[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [svcName, setSvcName] = useState('');
  const [svcDuration, setSvcDuration] = useState(30);
  const [svcCategoryId, setSvcCategoryId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cats, svcs] = await Promise.all([
        listVehicleCategories(sessionCtx),
        listServices(sessionCtx),
      ]);
      setCategories(cats);
      setServices(svcs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement catalogue');
    } finally {
      setLoading(false);
    }
  }, [sessionCtx]);

  useEffect(() => {
    void load();
  }, [load]);

  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catSlug.trim()) return;
    setBusy(true);
    setError('');
    try {
      await createVehicleCategory(sessionCtx, { name: catName.trim(), slug: catSlug.trim().toLowerCase() });
      setFeedback('Catégorie créée.');
      setCatName(''); setCatSlug('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  const addService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    setBusy(true);
    setError('');
    try {
      await createService(sessionCtx, {
        name: svcName.trim(),
        durationMinutes: svcDuration,
        categoryId: svcCategoryId || undefined,
      });
      setFeedback('Prestation créée.');
      setSvcName(''); setSvcDuration(30); setSvcCategoryId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  const toggleCategory = async (c: BusinessVehicleCategory) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      await updateVehicleCategory(sessionCtx, c.id, { isActive: !c.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible');
    } finally {
      setBusy(false);
    }
  };

  const toggleService = async (s: Service) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      await updateService(sessionCtx, s.id, { isActive: !s.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE_OUT_EXPO } }}
      className="space-y-5"
    >
      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-2.5 text-xs font-medium text-rose-500">{error}</div>
      )}
      {feedback && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">{feedback}</div>
      )}

      {/* Catégories de véhicules */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Catégories de véhicules</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Base de la grille tarifaire (`vehicle_categories`)</p>
          </div>
          <button type="button" onClick={() => void load()} aria-label="Recharger"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl erp-surface-sub bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-300 cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {canEdit && (
          <form onSubmit={addCategory} className="flex flex-col sm:flex-row gap-2.5">
            <input value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Nom (ex: Autocar) *" required
              className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white" />
            <input value={catSlug} onChange={(e) => setCatSlug(e.target.value)} placeholder="Slug (ex: autocar) *" required
              className="w-full sm:w-44 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white" />
            <motion.button whileTap={BUTTON_TAP} type="submit" disabled={busy}
              className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer">
              Ajouter
            </motion.button>
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button key={c.id} type="button" disabled={!canEdit || busy} onClick={() => void toggleCategory(c)}
              title={canEdit ? 'Activer / désactiver' : c.description}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:cursor-default ${
                c.isActive
                  ? 'bg-cyan-500/12 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                  : 'bg-slate-100 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-400 line-through'
              }`}>
              <Tag className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />{c.name}
            </button>
          ))}
          {!loading && categories.length === 0 && <span className="text-xs text-slate-500 dark:text-slate-400">Aucune catégorie.</span>}
        </div>
      </section>

      {/* Prestations */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">Prestations</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Catalogue (`services`) — les prix par catégorie vivent dans `service_prices` et sont appliqués à la commande
          </p>
        </div>

        {canEdit && (
          <form onSubmit={addService} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="Prestation (ex: Lavage moteur) *" required
              className="sm:col-span-2 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white" />
            <input type="number" min={5} max={480} value={svcDuration} onChange={(e) => setSvcDuration(Math.max(5, Math.round(Number(e.target.value))))}
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white" />
            <select value={svcCategoryId} onChange={(e) => setSvcCategoryId(e.target.value)}
              className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white">
              <option value="">Sans catégorie</option>
              {categories.filter((c) => c.isActive).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <motion.button whileTap={BUTTON_TAP} type="submit" disabled={busy}
              className="sm:col-span-4 min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-sm font-semibold erp-cta-cyan cursor-pointer">
              <Plus className="w-4 h-4 inline mr-1.5 -mt-0.5" /> Créer la prestation
            </motion.button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Prestation</th>
                <th className="py-2.5 pr-4 font-medium">Catégorie</th>
                <th className="py-2.5 pr-4 font-medium">Durée</th>
                <th className="py-2.5 pr-4 font-medium">Consommants (shampoing / cire / jantes)</th>
                <th className="py-2.5 text-right font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {services.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/60 dark:hover:bg-white/[0.03] transition-colors">
                  <td className="py-3 pr-4 font-medium text-slate-900 dark:text-white">{s.name}</td>
                  <td className="py-3 pr-4 text-slate-600 dark:text-slate-300">{s.categoryName || '—'}</td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">{s.durationMinutes} min</td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">{s.shampooMl} / {s.waxMl} / {s.rimCleanerMl} ml</td>
                  <td className="py-3 text-right">
                    <button type="button" disabled={!canEdit || busy} onClick={() => void toggleService(s)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer disabled:cursor-default ${
                        s.isActive ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200/60 dark:bg-white/[0.06] text-slate-400'
                      }`}>
                      {s.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && services.length === 0 && (
                <tr><td colSpan={5} className="py-6 text-center text-slate-500 dark:text-slate-400">Aucune prestation.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </motion.div>
  );
};
