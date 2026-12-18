import React from 'react';
import { QuickTicketModal, type QuickTicketModalProps } from './QuickTicketModal.tsx';
import { OrderModal } from './order/OrderModal.tsx';
import type { OrderModalProps } from './order/orderTypes.ts';

/** Compatibility facade: preserve the quick-ticket and historical order contracts. */
export function NewTicketModal(props: QuickTicketModalProps | OrderModalProps) {
  return 'onSubmit' in props ? <OrderModal {...props} /> : <QuickTicketModal {...props} />;
}
