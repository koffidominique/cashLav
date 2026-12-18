import React from 'react';
import { formatFCFAPrint, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';

export const ReceiptA4Paper: React.FC<{ receipt: ReceiptDocumentData }> = ({ receipt }) => {
  const formattedDate = new Date(receipt.issuedAt).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="bg-white text-slate-900 rounded-xl border border-slate-200 shadow-lg overflow-hidden text-xs">
      <div className="bg-[#0B0F17] text-white px-6 py-5 border-b-2 border-cyan-500 flex items-start justify-between gap-4">
        <div>
          <div className="text-base font-bold">{receipt.tenantName}</div>
          <div className="text-slate-300 text-[11px] mt-0.5">
            {receipt.stationName} ({receipt.stationCode}) · {receipt.commune}
          </div>
        </div>
        <div className="text-right">
          <div className="text-cyan-400 font-bold text-xs">{receipt.documentTitle}</div>
          <div className="font-mono font-semibold text-xs mt-0.5">
            {receipt.kind === 'WASH_RECEIPT' ? receipt.ticketNumber : receipt.reference}
          </div>
          <div className="text-slate-400 text-[11px]">{formattedDate}</div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {receipt.kind === 'WASH_RECEIPT' ? (
          <>
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Client & Véhicule</div>
                <div className="font-bold text-sm text-slate-900 mt-1">{receipt.clientName}</div>
                <div className="text-slate-600 font-mono">{receipt.clientPhone}</div>
                <div className="text-slate-700 mt-1 font-mono font-semibold">{receipt.licensePlate} · {receipt.vehicleModel}</div>
              </div>
              <div>
                <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Détails Station</div>
                <div className="mt-1 text-slate-700">Gabarit : {receipt.categoryLabel}</div>
                <div className="text-slate-700">Poste : {receipt.bayName}</div>
                <div className="text-slate-700">Laveur : {receipt.washerName}</div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-slate-100 px-4 py-2.5 flex justify-between font-semibold text-slate-700">
                <span>Désignation</span>
                <span>Montant (FCFA)</span>
              </div>
              <div className="divide-y divide-slate-200 px-4">
                <div className="py-3 flex justify-between items-center">
                  <span className="font-medium text-slate-900">{receipt.packageName}</span>
                  <span className="font-mono tabular-nums font-semibold">{formatFCFAPrint(receipt.basePriceFCFA)}</span>
                </div>
                {receipt.optionsPriceFCFA > 0 && (
                  <div className="py-3 flex justify-between items-center text-slate-600">
                    <span>Options ({receipt.extraOptions.join(', ')})</span>
                    <span className="font-mono tabular-nums">+{formatFCFAPrint(receipt.optionsPriceFCFA)}</span>
                  </div>
                )}
                {receipt.discountFCFA > 0 && (
                  <div className="py-3 flex justify-between items-center text-emerald-700 font-medium">
                    <span>Remise fidélité (10e lavage offert)</span>
                    <span className="font-mono tabular-nums">-{formatFCFAPrint(receipt.discountFCFA)}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <div className="w-full sm:w-72 rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5">
                <div className="flex justify-between items-center text-sm font-bold text-slate-900">
                  <span>Total Net</span>
                  <span className="font-mono tabular-nums text-emerald-700">{formatFCFAPrint(receipt.totalFCFA)}</span>
                </div>
                {receipt.isPaid ? (
                  <>
                    <div className="flex justify-between text-slate-600 font-mono tabular-nums">
                      <span>Espèces remises</span>
                      <span>{formatFCFAPrint(receipt.cashReceivedFCFA)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700 font-mono tabular-nums font-semibold">
                      <span>Monnaie rendue</span>
                      <span>{formatFCFAPrint(receipt.changeReturnedFCFA)}</span>
                    </div>
                    <div className="pt-1 text-[11px] text-slate-500">Payé en espèces · Caissier : {receipt.operatorName}</div>
                  </>
                ) : (
                  <div className="text-[11px] font-semibold text-amber-700">À régler en espèces au comptoir</div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1">
              <div className="font-semibold text-slate-900">Session : {receipt.sessionId} ({receipt.status})</div>
              <div className="text-slate-600">Ouverte le {new Date(receipt.openedAt).toLocaleString('fr-FR')} par {receipt.openedBy}</div>
              {receipt.closedAt && (
                <div className="text-slate-600">Clôturée le {new Date(receipt.closedAt).toLocaleString('fr-FR')} par {receipt.closedBy ?? receipt.openedBy}</div>
              )}
            </div>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl px-4">
              <div className="py-2.5 flex justify-between">
                <span>Fond initial</span><span className="font-mono tabular-nums">{formatFCFAPrint(receipt.openingFloatFCFA)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span>Entrées espèces (Lavages)</span><span className="font-mono tabular-nums text-emerald-700">+{formatFCFAPrint(receipt.totalCashInFCFA)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span>Sorties & avances</span><span className="font-mono tabular-nums text-rose-700">-{formatFCFAPrint(receipt.totalCashOutFCFA)}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span>Remboursements</span><span className="font-mono tabular-nums text-amber-700">-{formatFCFAPrint(receipt.totalRefundsFCFA)}</span>
              </div>
              <div className="py-3 flex justify-between font-bold text-sm">
                <span>Solde théorique tiroir</span><span className="font-mono tabular-nums">{formatFCFAPrint(receipt.expectedCashFCFA)}</span>
              </div>
              {typeof receipt.countedCashFCFA === 'number' && (
                <>
                  <div className="py-2.5 flex justify-between font-semibold">
                    <span>Comptage physique</span><span className="font-mono tabular-nums">{formatFCFAPrint(receipt.countedCashFCFA)}</span>
                  </div>
                  <div className="py-2.5 flex justify-between font-bold">
                    <span>Écart constaté</span><span className="font-mono tabular-nums">{formatFCFAPrint(receipt.varianceFCFA ?? 0)}</span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
          <span>Paiement en espèces FCFA (XOF) uniquement</span>
          <span>WashPilot ERP</span>
        </div>
      </div>
    </div>
  );
};
