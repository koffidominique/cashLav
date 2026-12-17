import React, { lazy, Suspense } from 'react';
import { MobileCashRegister } from '../../MobileCashRegister.tsx';
import type { CashRegisterViewProps } from '../../cashRegisterContract.ts';
import type { ReceiptDocumentData } from '../../../lib/receiptExport.ts';

const CashRegisterView = lazy(() => import('../../CashRegisterView.tsx').then(m => ({ default: m.CashRegisterView })));

interface Props extends CashRegisterViewProps {
  isMobile: boolean;
}

export function CashWorkspace({ isMobile, onOpenReceipt, ...props }: Props) {
  if (isMobile) {
    return <MobileCashRegister {...props} onOpenReceipt={(doc) => onOpenReceipt(doc as ReceiptDocumentData)} />;
  }
  return (
    <Suspense fallback={<div className="h-64 rounded-2xl bg-white dark:bg-[#131A26] erp-surface animate-pulse" />}>
      <CashRegisterView {...props} onOpenReceipt={onOpenReceipt} />
    </Suspense>
  );
}
