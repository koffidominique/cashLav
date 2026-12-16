import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { UserPlus } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { BUTTON_HOVER, BUTTON_TAP, EASE_OUT_EXPO } from '../lib/motion.ts';
import {
  formatFCFA,
  type AnalyticsOverview,
  type WasherRotationGroup,
  type WasherStatus,
  type WasherTeamRole,
  type WorkspaceSnapshot,
} from '../types/erp.ts';
import { WasherPayoutPanel } from './WasherPayoutPanel.tsx';

interface WashersViewProps {
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  onCreateWasher: (payload: {
    fullName: string;
    phone: string;
    specialty: string;
    teamRole?: WasherTeamRole;
    rotationGroup?: WasherRotationGroup;
  }) => Promise<void>;
  onUpdateStatus: (washerId: string, status: WasherStatus) => Promise<void>;
  onRecordPayouts: (
    payload: {
      payouts: Array<{
        washerId: string;
        commissionSettledFCFA: number;
        tipFromDrawerFCFA: number;
        label?: string;
      }>;
      note?: string;
    },
    idempotencyKey: string
  ) => Promise<void>;
}

export const WashersView: React.FC<WashersViewProps> = ({
  workspace,
  analytics,
  onCreateWasher,
  onUpdateStatus,
  onRecordPayouts,
}) => {
  const isOnline = useOnlineStatus();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+225 ');
  const [specialty, setSpecialty] = useState('Lavage Complet');
  const [teamRole, setTeamRole] = useState<WasherTeamRole>('LAVEUR');
  const [rotationGroup, setRotationGroup] = useState<WasherRotationGroup>('EQUIPE_A');
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);

  const rows = useMemo(() => {
    return workspace.washers.map((w) => {
      const stats = analytics?.washerLeaderboard.find((l) => l.washerId === w.id);
      const washCount = stats?.washCount ?? 0;
      const generatedRevenueFCFA = stats?.generatedRevenueFCFA ?? 0;
      const totalCommission = stats?.commissionsFCFA ?? 0;
      const advances = stats?.advancesFCFA ?? 0;
      const netDue = stats?.netPayableFCFA ?? 0;
      return {
        ...w,
        washCount,
        generatedRevenueFCFA,
        totalCommission,
        advances,
        netDue,
      };
    });
  }, [workspace.washers, analytics]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !isOnline) return;
    setBusy(true);
    try {
      await onCreateWasher({
        fullName: fullName.trim(),
        phone: phone.trim(),
        specialty,
        teamRole,
        rotationGroup,
      });
      setFullName('');
      setPhone('+225 ');
      setTeamRole('LAVEUR');
      setShowAdd(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Équipe de lavage & paie · {activeStation?.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Commissions et avances calculées côté serveur depuis le grand livre et les tickets encaissés
          </p>
        </div>

        <motion.button
          whileHover={BUTTON_HOVER}
          whileTap={BUTTON_TAP}
          type="button"
          disabled={!isOnline}
          onClick={() => setShowAdd(!showAdd)}
          className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-2 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Nouveau laveur</span>
        </motion.button>
      </div>

      <AnimatePresence>
        {showAdd && (
          <motion.form
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
            exit={{ opacity: 0, y: -8, scale: 0.985, transition: { duration: 0.16 } }}
            onSubmit={handleAdd}
            className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Nom complet</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex: Diabaté Karim"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Téléphone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Spécialité</label>
              <input
                type="text"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Rôle</label>
              <select
                value={teamRole}
                onChange={(e) => setTeamRole(e.target.value as WasherTeamRole)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
              >
                <option value="LAVEUR">Laveur</option>
                <option value="CHEF_EQUIPE">Chef d’équipe</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Rotation</label>
              <select
                value={rotationGroup}
                onChange={(e) => setRotationGroup(e.target.value as WasherRotationGroup)}
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
              >
                <option value="EQUIPE_A">Équipe A</option>
                <option value="EQUIPE_B">Équipe B</option>
                <option value="POLYVALENT">Polyvalent</option>
              </select>
            </div>
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={busy || !isOnline}
              className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald cursor-pointer"
            >
              Enregistrer
            </motion.button>
          </motion.form>
        )}
      </AnimatePresence>

      <div className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-5 font-medium">Laveur</th>
                <th className="py-3.5 px-4 font-medium">Spécialité</th>
                <th className="py-3.5 px-4 font-medium">Statut</th>
                <th className="py-3.5 px-4 text-right font-medium">Lavages (Période)</th>
                <th className="py-3.5 px-4 text-right font-medium">Commission</th>
                <th className="py-3.5 px-4 text-right font-medium">Avances caisse</th>
                <th className="py-3.5 px-5 text-right font-medium">Net à payer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    Aucun laveur affecté à cette station pour le moment.
                  </td>
                </tr>
              ) : (
                rows.map((w) => (
                  <tr key={w.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03] transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {w.fullName}
                        {w.teamRole === 'CHEF_EQUIPE' && (
                          <span className="ml-1.5 text-[11px] font-medium text-cyan-500">
                            · Chef d’équipe
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {w.phone}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      <div>{w.specialty}</div>
                      <div className="text-[11px] text-slate-400">
                        {w.rotationGroup === 'EQUIPE_B'
                          ? 'Équipe B'
                          : w.rotationGroup === 'POLYVALENT'
                            ? 'Polyvalent'
                            : 'Équipe A'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        disabled={w.status === 'EN_POSTE' || !isOnline}
                        value={w.status}
                        onChange={(e) => onUpdateStatus(w.id, e.target.value as WasherStatus)}
                        className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-medium bg-transparent ${
                          w.status === 'DISPONIBLE'
                            ? 'border-emerald-500/35 text-emerald-500'
                            : w.status === 'EN_POSTE'
                              ? 'border-amber-500/35 text-amber-500'
                              : 'border-slate-300 dark:border-white/15 text-slate-500'
                        }`}
                      >
                        <option value="DISPONIBLE">Disponible</option>
                        <option value="EN_POSTE">En poste</option>
                        <option value="REPOS">Repos</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                      {w.washCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatFCFA(w.totalCommission)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-rose-500">
                      -{formatFCFA(w.advances)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums font-semibold text-emerald-500">
                      {formatFCFA(w.netDue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <WasherPayoutPanel
        workspace={workspace}
        rows={rows}
        onRecordPayouts={onRecordPayouts}
      />
    </div>
  );
};
