import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { BUTTON_TAP } from '../lib/motion.ts';
import {
  listMembers,
  listPermissions,
  updateMemberPermissions,
  type SessionContext,
} from '../lib/api.ts';
import type { Member, MemberPermission, Permission } from '../types/erp.ts';

/**
 * Panneau « Équipe & permissions » : lit les membres et leurs permissions
 * depuis l'API RBAC (roles / permissions / user_permission_overrides).
 * Un utilisateur OWNER peut ajuster les surcharges par membre ; les autres
 * rôles sont en lecture seule.
 */
const PERMISSION_LABELS: Record<string, string> = {
  'cash.open': 'Ouvrir la caisse',
  'cash.payment': 'Encaisser espèces',
  'cash.refund': 'Remboursement compensatoire',
  'cash.expense': 'Dépenses caisse',
  'cash.close': 'Clôture Z / billetage',
  'order.create': 'Créer une commande',
  'order.status': 'Changer le statut ticket',
  'washer.manage': 'Gérer l\\u2019équipe de laveurs',
  'inventory.manage': 'Gérer les stocks',
  'settings.manage': 'Paramètres entreprise & station',
  'planning.manage': 'Gérer plannings & congés',
  'members.manage': 'Gérer les membres & permissions',
  'sms.manage': 'Passerelle SMS',
  'catalog.manage': 'Catalogue & tarifs',
};

const ROLE_BADGES: Record<string, string> = {
  OWNER: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
  TENANT_ADMIN: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400',
  MANAGER: 'bg-indigo-500/15 text-indigo-500',
  STATION_MANAGER: 'bg-indigo-500/15 text-indigo-500',
  CASHIER: 'bg-slate-500/15 text-slate-500',
};

export const RBACPanel: React.FC<{ sessionCtx: SessionContext; isOwner: boolean }> = ({
  sessionCtx,
  isOwner,
}) => {
  const [members, setMembers] = useState<Member[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [grants, setGrants] = useState<Record<string, Record<string, boolean>>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [memberList, permList] = await Promise.all([
        listMembers(sessionCtx),
        listPermissions(sessionCtx),
      ]);
      setMembers(memberList);
      setPermissions(permList);
      const next: Record<string, Record<string, boolean>> = {};
      for (const m of memberList) {
        try {
          const perms: MemberPermission[] = await import('../lib/api.ts').then((api) =>
            api.getMemberPermissions(sessionCtx, m.userId)
          );
          next[m.userId] = Object.fromEntries(perms.map((p) => [p.slug, p.allowed]));
        } catch {
          next[m.userId] = {};
        }
      }
      setGrants(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement équipe & permissions');
    } finally {
      setBusy(false);
    }
  }, [sessionCtx]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (userId: string, slug: string) => {
    if (!isOwner) return;
    const nextValue = !(grants[userId]?.[slug] ?? true);
    setGrants((prev) => ({
      ...prev,
      [userId]: { ...(prev[userId] ?? {}), [slug]: nextValue },
    }));
    setBusy(true);
    try {
      await updateMemberPermissions(sessionCtx, userId, { permissions: { [slug]: nextValue } });
      setFeedback('Permission mise à jour (journalisée dans permission_audit_logs).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur mise à jour permission');
      void load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-500" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Équipe & permissions (RBAC)
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={busy}
          className="min-h-[38px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
          Actualiser
        </button>
      </div>
      {error && (
        <p className="text-xs font-medium text-rose-500">{error}</p>
      )}
      {feedback && (
        <p className="text-xs font-medium text-emerald-500">{feedback}</p>
      )}
      {members.length === 0 && !error ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Aucun membre rattaché. Utilisez l’API <code className="font-mono">POST /api/v1/app/members</code>{' '}
          pour rattacher des comptes confirmés.
        </p>
      ) : (
        <div className="space-y-2">
          {members.map((m) => {
            const memberPerms = permissions.length > 0 ? permissions : [];
            const isOpen = expanded === m.userId;
            return (
              <div
                key={m.id}
                className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {m.fullName || m.email}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">{m.email}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        ROLE_BADGES[m.role] ?? 'bg-slate-500/15 text-slate-500'
                      }`}
                    >
                      {m.role}
                    </span>
                  </div>
                  <motion.button
                    whileTap={BUTTON_TAP}
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : m.userId)}
                    className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#131A26] erp-surface text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {isOpen ? 'Fermer' : 'Permissions'}
                  </motion.button>
                </div>
                {isOpen && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {memberPerms.map((p) => {
                      const allowed = grants[m.userId]?.[p.slug] ?? true;
                      return (
                        <button
                          key={p.slug}
                          type="button"
                          disabled={!isOwner || busy}
                          onClick={() => void toggle(m.userId, p.slug)}
                          className={`min-h-[36px] px-3 rounded-lg text-[11px] font-medium text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 border transition-colors ${
                            allowed
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                          }`}
                        >
                          {PERMISSION_LABELS[p.slug] ?? p.slug}
                          <span className="float-right font-mono">{allowed ? '✓' : '✕'}</span>
                        </button>
                      );
                    })}
                    {memberPerms.length === 0 && (
                      <p className="text-[11px] text-slate-500 sm:col-span-2">
                        Aucune permission configurée : le socle par défaut du rôle s’applique
                        (matrice serveur).
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {!isOwner && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Lecture seule : seul le propriétaire de l’entreprise (OWNER / TENANT_ADMIN) peut ajuster
          les surcharges de permissions.
        </p>
      )}
    </section>
  );
};
