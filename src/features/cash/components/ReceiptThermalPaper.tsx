import React from 'react';
import { formatFCFAPrint, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';

export const ReceiptThermalPaper: React.FC<{
  receipt: ReceiptDocumentData;
  isNarrow: boolean;
}> = ({ receipt, isNarrow }) => {
  const formattedDate = new Date(receipt.issuedAt).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className={`mx-auto bg-[#FAF9F5] text-slate-900 rounded-lg border border-slate-300 shadow-lg font-mono leading-relaxed ${
        isNarrow ? 'max-w-[235px] p-3.5 text-[11px]' : 'max-w-[320px] p-5 text-xs'
      }`}
    >
      <div className="text-center pb-2.5 border-b border-dashed border-slate-400">
        <div className="font-bold text-sm uppercase tracking-tight">{receipt.tenantName}</div>
        <div className="font-semibold">{receipt.stationName} ({receipt.stationCode})</div>
        <div className="text-[10px] text-slate-600">{receipt.commune}</div>
      </div>

      <div className="text-center py-2 border-b border-dashed border-slate-400">
        <div className="font-bold">{receipt.documentTitle}</div>
        <div className="text-[10px] text-slate-600">{formattedDate}</div>
      </div>

      {receipt.kind === 'WASH_RECEIPT' ? (
        <>
          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between"><span className="text-slate-600">Ticket N°</span><span className="font-bold">{receipt.ticketNumber}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Plaque</span><span className="font-bold">{receipt.licensePlate}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-600">Véhicule</span><span className="text-right truncate">{receipt.vehicleModel}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Gabarit</span><span>{receipt.categoryLabel}</span></div>
            <div className="flex justify-between gap-2"><span className="text-slate-600">Client</span><span className="text-right truncate">{receipt.clientName}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">Poste</span><span>{receipt.bayName}</span></div>
          </div>

          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between font-semibold">
              <span>{receipt.packageName}</span>
              <span className="tabular-nums">{formatFCFAPrint(receipt.basePriceFCFA)}</span>
            </div>
            {receipt.optionsPriceFCFA > 0 && (
              <div>
                <div className="flex justify-between"><span>Options</span><span className="tabular-nums">+{formatFCFAPrint(receipt.optionsPriceFCFA)}</span></div>
                <div className="text-[10px] text-slate-600 pl-2">{receipt.extraOptions.join(', ')}</div>
              </div>
            )}
            {receipt.discountFCFA > 0 && (
              <div className="flex justify-between text-emerald-800">
                <span>Fidélité 10e</span><span className="tabular-nums">-{formatFCFAPrint(receipt.discountFCFA)}</span>
              </div>
            )}
          </div>

          <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL NET</span><span className="tabular-nums">{formatFCFAPrint(receipt.totalFCFA)}</span>
            </div>
            {receipt.isPaid ? (
              <>
                <div className="flex justify-between text-[11px]"><span>Espèces remises</span><span className="tabular-nums">{formatFCFAPrint(receipt.cashReceivedFCFA)}</span></div>
                <div className="flex justify-between text-[11px] font-semibold"><span>Monnaie rendue</span><span className="tabular-nums">{formatFCFAPrint(receipt.changeReturnedFCFA)}</span></div>
                <div className="flex justify-between text-[10px] text-slate-600 pt-1"><span>Caissier</span><span>{receipt.operatorName}</span></div>
              </>
            ) : (
              <div className="text-center font-bold text-[11px] pt-1">À PAYER EN ESPÈCES AU RETRAIT</div>
            )}
          </div>
        </>
      ) : (
        <div className="py-2.5 space-y-1 border-b border-dashed border-slate-400">
          <div className="flex justify-between"><span>Statut</span><span className="font-bold">{receipt.status}</span></div>
          <div className="flex justify-between"><span>Fond initial</span><span className="tabular-nums">{formatFCFAPrint(receipt.openingFloatFCFA)}</span></div>
          <div className="flex justify-between"><span>Entrées lavages</span><span className="tabular-nums">+{formatFCFAPrint(receipt.totalCashInFCFA)}</span></div>
          <div className="flex justify-between"><span>Sorties caisse</span><span className="tabular-nums">-{formatFCFAPrint(receipt.totalCashOutFCFA)}</span></div>
          <div className="flex justify-between"><span>Remboursements</span><span className="tabular-nums">-{formatFCFAPrint(receipt.totalRefundsFCFA)}</span></div>
          <div className="pt-1.5 mt-1.5 border-t border-dashed border-slate-400 flex justify-between font-bold">
            <span>THÉORIQUE</span><span className="tabular-nums">{formatFCFAPrint(receipt.expectedCashFCFA)}</span>
          </div>
          {typeof receipt.countedCashFCFA === 'number' && (
            <>
              <div className="flex justify-between font-bold"><span>COMPTÉ</span><span className="tabular-nums">{formatFCFAPrint(receipt.countedCashFCFA)}</span></div>
              <div className="flex justify-between font-bold"><span>ÉCART</span><span className="tabular-nums">{formatFCFAPrint(receipt.varianceFCFA ?? 0)}</span></div>
            </>
          )}
        </div>
      )}

      <div className="pt-2.5 text-center text-[10px] text-slate-600 space-y-0.5">
        <div>Paiement en espèces FCFA uniquement</div>
        <div className="font-bold text-slate-900">Merci de votre confiance !</div>
      </div>
    </div>
  );
};
