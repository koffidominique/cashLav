import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { BUTTON_HOVER, BUTTON_TAP, EASE_OUT_EXPO } from '../lib/motion.ts';
import {
  formatFCFA,
  SMS_PROVIDER_LABELS,
  type SmsGatewayProvider,
  type SmsMessageLog,
  type UserRole,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface SmsGatewaySettingsPanelProps {
  workspace: WorkspaceSnapshot;
  actorRole: UserRole;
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
}

const PROVIDERS: SmsGatewayProvider[] = [
  'ORANGE_CI_SMS',
  'MTN_CI_SMS',
  'MOOV_CI_SMS',
  'LAFRICAINEMOBILE_CI',
];

export const SmsGatewaySettingsPanel: React.FC<SmsGatewaySettingsPanelProps> = (props) => props.workspace.smsConfig && !props.workspace.access?.redacted.includes('sms') ? <SmsGatewaySettingsPanelContent {...props} /> : <div role="alert">Données SMS masquées.</div>;
const SmsGatewaySettingsPanelContent: React.FC<SmsGatewaySettingsPanelProps> = ({
  workspace,
  actorRole,
  onSaveSmsConfig,
  onSendSms,
}) => {
  const isOnline = useOnlineStatus();
  const canEdit = actorRole !== 'CASHIER';
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const [enabled, setEnabled] = useState(workspace.smsConfig!.enabled);
  const [provider, setProvider] = useState<SmsGatewayProvider>(workspace.smsConfig!.provider);
  const [senderId, setSenderId] = useState(workspace.smsConfig!.senderId);
  const [templateText, setTemplateText] = useState(workspace.smsConfig!.templateText);
  const [costPerSmsFCFA, setCostPerSmsFCFA] = useState(workspace.smsConfig!.costPerSmsFCFA);
  const [failRate, setFailRate] = useState(workspace.smsConfig!.simulateFailureRatePercent);

  const [testPhone, setTestPhone] = useState('+225 07 58 21 04 90');
  const [testClient, setTestClient] = useState('M. Diallo');
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');

  const previewText = useMemo(() => {
    return (templateText || '')
      .replace(/\{client\}/g, 'Mme Kouamé')
      .replace(/\{modele\}/g, 'Hyundai Elantra')
      .replace(/\{plaque\}/g, '1942 HG 01')
      .replace(/\{station\}/g, activeStation?.name ?? 'Cocody Riviera 2')
      .replace(/\{ticket\}/g, 'WF-2052')
      .replace(/\{montant\}/g, '4 000 FCFA');
  }, [templateText, activeStation?.name]);

  const smsStats = useMemo(() => {
    const delivered = workspace.smsLogs.filter((m) => m.status === 'DELIVERED');
    const failed = workspace.smsLogs.filter((m) => m.status === 'FAILED');
    const totalCost = delivered.reduce((s, m) => s + m.costFCFA, 0);
    return {
      total: workspace.smsLogs.length,
      deliveredCount: delivered.length,
      failedCount: failed.length,
      totalCost,
    };
  }, [workspace.smsLogs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !canEdit) return;
    setBusy(true);
    setStatusNotice('');
    setErrorNotice('');
    try {
      await onSaveSmsConfig({
        enabled,
        provider,
        senderId,
        templateText,
        costPerSmsFCFA,
        simulateFailureRatePercent: failRate,
      });
      setStatusNotice('Passerelle SMS Côte d’Ivoire configurée et enregistrée.');
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Erreur configuration SMS');
    } finally {
      setBusy(false);
    }
  };

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !testPhone.trim()) return;
    setBusy(true);
    setStatusNotice('');
    setErrorNotice('');
    try {
      const log = await onSendSms({
        recipientPhone: testPhone.trim(),
        clientName: testClient.trim() || 'Test Client',
        customMessage: previewText,
        triggerType: 'GATEWAY_TEST',
      });
      if (log.status === 'FAILED') setErrorNotice(`Échec simulé : ${log.errorReason || log.deliveryReceiptCode}`);
      else setStatusNotice(`SMS simulé livré à ${log.recipientPhone} via ${SMS_PROVIDER_LABELS[provider]}.`);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Erreur envoi SMS test');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async (ticketId?: string, recipientPhone?: string) => {
    if (!isOnline) return;
    setBusy(true);
    setStatusNotice('');
    setErrorNotice('');
    try {
      const log = await onSendSms({
        ticketId,
        recipientPhone,
        triggerType: 'MANUAL_RESEND',
      });
      if (log.status === 'FAILED') setErrorNotice(`Échec simulé : ${log.errorReason || log.deliveryReceiptCode}`);
      else setStatusNotice(`SMS simulé renvoyé vers ${log.recipientPhone}.`);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : 'Erreur renvoi SMS');
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      key="settings-sms-ci"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
      className="space-y-5"
    >
      {statusNotice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          {statusNotice}
        </div>
      )}
      {errorNotice && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs font-medium text-rose-500">
          {errorNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-500" />
                <span>Passerelle SMS automatique · Côte d’Ivoire (+225)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simulation locale · aucun SMS réel. Déclenchement dès le statut « Prêt à encaisser ».
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-cyan-500"
              />
              <span className={enabled ? 'text-emerald-500' : 'text-slate-400'}>
                {enabled ? 'Envoi auto actif' : 'Envoi auto en pause'}
              </span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Agrégateur / Opérateur local CI
              </label>
              <select
                disabled={!canEdit}
                value={provider}
                onChange={(e) => setProvider(e.target.value as SmsGatewayProvider)}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white disabled:opacity-60"
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {SMS_PROVIDER_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Sender ID ARTCI (11 car. max)
              </label>
              <input
                type="text"
                maxLength={11}
                disabled={!canEdit}
                value={senderId}
                onChange={(e) => setSenderId(e.target.value.toUpperCase())}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Coût unitaire simulé (FCFA / SMS)
              </label>
              <input
                type="number"
                min={0}
                step={5}
                disabled={!canEdit}
                value={costPerSmsFCFA}
                onChange={(e) => setCostPerSmsFCFA(Math.max(0, Math.round(Number(e.target.value))))}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Taux d’échec réseau simulé (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canEdit}
                value={failRate}
                onChange={(e) =>
                  setFailRate(Math.max(0, Math.min(100, Math.round(Number(e.target.value)))))
                }
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Modèle SMS client (variables : {'{client}'}, {'{modele}'}, {'{plaque}'}, {'{station}'},{' '}
              {'{ticket}'}, {'{montant}'})
            </label>
            <textarea
              rows={3}
              disabled={!canEdit}
              value={templateText}
              onChange={(e) => setTemplateText(e.target.value)}
              className="w-full rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3 text-xs text-slate-900 dark:text-white disabled:opacity-60"
            />
            <div className="mt-2 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-cyan-600 dark:text-cyan-400">Aperçu ({senderId}) : </span>
              {previewText}
            </div>
          </div>

          <div className="flex justify-end">
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={busy || !isOnline || !canEdit}
              className="min-h-[42px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Enregistrer passerelle SMS</span>
            </motion.button>
          </div>
        </form>

        {/* Test SMS & Telemetry */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-500" />
              <span>Test envoi & Routage +225</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Détection automatique Orange (07), MTN (05) et Moov Africa (01)
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
              <div className="text-[11px] text-slate-500">Livrés</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-500">
                {smsStats.deliveredCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
              <div className="text-[11px] text-slate-500">Échecs</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-500">
                {smsStats.failedCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3">
              <div className="text-[11px] text-slate-500">Coût cumulé</div>
              <div className="mt-1 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(smsStats.totalCost)}
              </div>
            </div>
          </div>

          <form onSubmit={handleTestSend} className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Numéro mobile Côte d’Ivoire (+225 · 10 chiffres)
              </label>
              <input
                type="tel"
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+225 07 58 21 04 90"
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono text-slate-900 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Nom destinataire test
              </label>
              <input
                type="text"
                value={testClient}
                onChange={(e) => setTestClient(e.target.value)}
                className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <motion.button
              whileHover={BUTTON_HOVER}
              whileTap={BUTTON_TAP}
              type="submit"
              disabled={busy || !isOnline}
              className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-emerald inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Simuler un envoi SMS test</span>
            </motion.button>
          </form>
        </section>
      </div>

      {/* SMS Dispatch Journal */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Journal des SMS envoyés · {activeStation?.name} ({workspace.smsLogs.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Accusés de réception passerelle CI, opérateur mobile détecté et coût unitaire FCFA
          </p>
        </div>

        {workspace.smsLogs.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucun SMS envoyé pour le moment sur cette station.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Horodatage</th>
                  <th className="py-2.5 pr-3 font-medium">Client & Téléphone</th>
                  <th className="py-2.5 pr-3 font-medium">Opérateur / Passerelle</th>
                  <th className="py-2.5 pr-3 font-medium">Message</th>
                  <th className="py-2.5 pr-3 font-medium">Statut DLR</th>
                  <th className="py-2.5 text-right font-medium">Coût / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                {workspace.smsLogs.slice(0, 20).map((log) => (
                  <tr
                    key={log.id}
                    className="align-top hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      <div>
                        {new Date(log.createdAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                      <div className="text-[10px] text-slate-400">{log.gatewayMessageId}</div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-white">{log.clientName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{log.recipientPhone}</div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <div className="text-slate-700 dark:text-slate-200">{log.carrierLabel}</div>
                      <div className="text-[11px] text-slate-400">
                        {log.senderId} · {log.latencyMs} ms
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 max-w-xs">
                      <div className="text-slate-700 dark:text-slate-300 line-clamp-2">
                        {log.messageBody}
                      </div>
                      {log.ticketNumber && (
                        <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 mt-0.5">
                          {log.ticketNumber} · {log.licensePlate}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-semibold ${
                          log.status === 'DELIVERED' ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {log.status === 'DELIVERED' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{log.deliveryReceiptCode}</span>
                      </span>
                      {log.errorReason && (
                        <div className="text-[10px] text-rose-400 max-w-[160px] truncate">
                          {log.errorReason}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                          {formatFCFA(log.costFCFA)}
                        </span>
                        {log.ticketId && (
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => handleResend(log.ticketId, log.recipientPhone)}
                            title="Renvoyer SMS"
                            className="min-h-[30px] px-2 rounded-lg erp-surface-sub text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Renvoyer</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </motion.div>
  );
};
