import React, { lazy } from 'react';
import { AnimatePresence } from 'framer-motion';
import { NewTicketModal } from '../../NewTicketModal.tsx';
import { MobileNewTicketFlow } from '../../MobileNewTicketFlow.tsx';
import { CashCheckoutModal } from '../../CashCheckoutModal.tsx';
import type { OrderPayload } from '../../order/orderTypes.ts';
import type { ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import type { WashTicket, WorkspaceSnapshot } from '../../../types/erp.ts';

const ReceiptExportModal = lazy(() => import('../../ReceiptExportModal.tsx').then(m => ({ default: m.ReceiptExportModal })));

interface Props {
  workspace: WorkspaceSnapshot | null;
  isMobile: boolean;
  showNewTicket: boolean;
  showMobileNewTicketFlow: boolean;
  defaultBayId?: string;
  defaultPackageId?: string;
  checkoutTicket: WashTicket | null;
  receiptData: ReceiptDocumentData | null;
  queuedTicketIds: Set<string>;
  onCloseTicket: () => void;
  onCloseMobileTicket: () => void;
  onCloseCheckout: () => void;
  onCloseReceipt: () => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onSubmitOrder: (payload: OrderPayload, key: string) => Promise<void>;
  onConfirmCash: (id: string, amount: number, key: string) => Promise<void>;
  onQueueOfflineCash: (ticket: WashTicket, amount: number, key: string) => Promise<void>;
}

export function BusinessModals({ workspace, isMobile, showNewTicket, showMobileNewTicketFlow,
  defaultBayId, defaultPackageId, checkoutTicket, receiptData, queuedTicketIds,
  onCloseTicket, onCloseMobileTicket, onCloseCheckout, onCloseReceipt, onOpenReceipt,
  onSubmitOrder, onConfirmCash, onQueueOfflineCash }: Props) {
  const activeStation = workspace?.stations?.find((station) => station.id === workspace.activeStationId);
  const openSession = workspace?.cashSessions?.find((session) => session.status === 'OUVERTE');
  return <>
        <AnimatePresence>
          {workspace && showNewTicket && (
            <NewTicketModal
              key="new-ticket-modal"
              workspace={workspace}
              defaultBayId={defaultBayId}
              defaultPackageId={defaultPackageId}
              onClose={() => onCloseTicket()}
              onSubmit={(payload, key) =>
                onSubmitOrder(payload, key)
              }
            />
          )}
        </AnimatePresence>

        {isMobile && (
          <AnimatePresence>
            {workspace && showMobileNewTicketFlow && (
              <MobileNewTicketFlow
                key="mobile-new-ticket-flow"
                workspace={workspace}
                defaultBayId={defaultBayId}
                defaultPackageId={defaultPackageId}
                onClose={() => onCloseMobileTicket()}
                onSubmit={(payload, key) =>
                  onSubmitOrder(payload, key)
                }
              />
            )}
          </AnimatePresence>
        )}

        <AnimatePresence>
          {workspace && checkoutTicket && (
            <CashCheckoutModal
              key={`checkout-${checkoutTicket.id}`}
              ticket={checkoutTicket}
              workspace={workspace}
              stationName={activeStation?.name ?? 'Station'}
              commune={activeStation?.commune ?? 'Abidjan'}
              cashSessionOpen={Boolean(openSession)}
              isQueuedOffline={queuedTicketIds.has(checkoutTicket.id)}
              onClose={() => onCloseCheckout()}
              onOpenReceiptPreview={(doc) => onOpenReceipt(doc)}
              onConfirmCash={(id, amount, key) =>
                onConfirmCash(id, amount, key)
              }
              onQueueOfflineCash={onQueueOfflineCash}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {receiptData && (
            <ReceiptExportModal
              key="receipt-export-modal"
              receipt={receiptData}
              onClose={() => onCloseReceipt()}
            />
          )}
        </AnimatePresence>

  </>;
}
