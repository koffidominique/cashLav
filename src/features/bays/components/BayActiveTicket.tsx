import React from 'react';
import { AlertTriangle, Clock, Send } from 'lucide-react';
import { TICKET_STATUS_LABELS, type WashTicket, type WorkspaceSnapshot } from '../../../types/erp.ts';
import { computeBaySla, formatBayTimer } from '../utils/baySla.ts';

export function BayActiveTicket({ activeTicket, sla, washer, activeSms, nowMs, isOnline, smsBusyId, onManualSms }: {
  activeTicket: WashTicket; sla: ReturnType<typeof computeBaySla>;
  washer: WorkspaceSnapshot['washers'][number] | undefined; activeSms: WorkspaceSnapshot['smsLogs'][number] | undefined;
  nowMs: number; isOnline: boolean; smsBusyId: string | null; onManualSms: (ticketId: string) => Promise<void>;
}) {
  return (
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {activeTicket.licensePlate}
                      </span>
                      <span
                        className={`font-mono text-xs tabular-nums inline-flex items-center gap-1 font-semibold ${
                          sla.level === 'OVERDUE'
                            ? 'text-rose-500'
                            : sla.level === 'WARNING'
                              ? 'text-amber-500'
                              : 'text-cyan-600 dark:text-cyan-400'
                        }`}
                      >
                        {sla.level === 'OVERDUE' ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                        {formatBayTimer(activeTicket.startedAt, nowMs)}
                      </span>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          sla.level === 'OVERDUE'
                            ? 'bg-rose-500'
                            : sla.level === 'WARNING'
                              ? 'bg-amber-500'
                              : 'bg-cyan-500'
                        }`}
                        style={{ width: `${sla.progressPercent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        {activeTicket.vehicleModel} · {activeTicket.packageName}
                      </span>
                      <span
                        className={`font-mono tabular-nums shrink-0 font-semibold ${
                          sla.level === 'OVERDUE'
                            ? 'text-rose-500'
                            : sla.level === 'WARNING'
                              ? 'text-amber-500'
                              : 'text-slate-400'
                        }`}
                      >
                        {sla.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {TICKET_STATUS_LABELS[activeTicket.status]}
                      {washer ? ` · ${washer.fullName}` : ''}
                    </div>

                    {activeTicket.status === 'FINITION' && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={activeSms?.status === 'FAILED' ? 'text-rose-500' : activeSms?.status === 'DELIVERED' ? 'text-emerald-500' : 'text-slate-400'}>
                          {activeSms?.status === 'FAILED'
                            ? `Échec SMS (${activeSms.deliveryReceiptCode})`
                            : activeSms?.status === 'DELIVERED'
                              ? `SMS livré (${activeSms.carrierLabel})`
                              : 'SMS non envoyé'}
                        </span>
                        <button
                          type="button"
                          disabled={!isOnline || smsBusyId === activeTicket.id}
                          onClick={() => onManualSms(activeTicket.id)}
                          className="inline-flex items-center gap-1 text-cyan-500 hover:underline disabled:opacity-45 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {smsBusyId === activeTicket.id ? 'Envoi…' : 'Renvoyer'}
                        </button>
                      </div>
                    )}
                  </div>
  );
}
