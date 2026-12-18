import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CashWorkspace } from '../components/app/cash/CashWorkspace.tsx';
import type { CashRegisterViewProps } from '../components/cashRegisterContract.ts';
import type { SessionContext } from '../lib/api.ts';
import type { ReceiptDocumentData } from '../lib/receiptExport.ts';
import type { WashTicket, WorkspaceSnapshot } from '../types/erp.ts';

const receipt = { documentTitle: 'Test' } as unknown as ReceiptDocumentData;
const ticket = { id: 'ticket' } as WashTicket;
const expense = { category: 'DIVERS' as const, description: 'Achat', amountFCFA: 2000 };
const refund = { parentEntryId: 'entry', amountFCFA: 1000, reason: 'Erreur' };
const close = { countedCashFCFA: 5000 };
function CashStub({ onOpenRegister, onAddExpense, onRefund, onCloseRegister, onOpenCheckout, onOpenReceipt }: Omit<CashRegisterViewProps, 'onOpenNewTicket'>) {
  return <div>
    <button onClick={() => onOpenRegister(3000, 'open-key')}>Ouvrir</button>
    <button onClick={() => onAddExpense(expense, 'expense-key')}>Dépense</button>
    <button onClick={() => onRefund(refund, 'refund-key')}>Rembourser</button>
    <button onClick={() => onCloseRegister(close, 'close-key')}>Clôturer</button>
    <button onClick={() => onOpenCheckout(ticket)}>Encaisser</button>
    <button onClick={() => onOpenReceipt(receipt)}>Reçu</button>
  </div>;
}
vi.mock('../components/MobileCashRegister.tsx', () => ({ MobileCashRegister: CashStub }));
vi.mock('../components/CashRegisterView.tsx', () => ({ CashRegisterView: CashStub }));
afterEach(cleanup);

function props(isMobile: boolean) {
  return { isMobile, workspace: {} as WorkspaceSnapshot, sessionCtx: {} as SessionContext, actorRole: 'CASHIER' as const,
    queuedTicketIds: new Set(['queued']), onOpenRegister: vi.fn().mockResolvedValue(undefined),
    onAddExpense: vi.fn().mockResolvedValue(undefined), onRefund: vi.fn().mockResolvedValue(undefined),
    onCloseRegister: vi.fn().mockResolvedValue(undefined), onOpenCheckout: vi.fn(), onOpenReceipt: vi.fn(), onOpenNewTicket: vi.fn() };
}

describe.each([['mobile', true], ['desktop', false]])('caisse %s', (_label, isMobile) => {
  it('transmet les montants, objets, clés et actions sans modification', async () => {
    const p = props(isMobile);
    render(<CashWorkspace {...p} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dépense' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rembourser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clôturer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Encaisser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reçu' }));
    expect(p.onOpenRegister).toHaveBeenCalledWith(3000, 'open-key');
    expect(p.onAddExpense).toHaveBeenCalledWith(expense, 'expense-key');
    expect(p.onRefund).toHaveBeenCalledWith(refund, 'refund-key');
    expect(p.onCloseRegister).toHaveBeenCalledWith(close, 'close-key');
    expect(p.onOpenCheckout).toHaveBeenCalledWith(ticket);
    expect(p.onOpenReceipt).toHaveBeenCalledWith(receipt);
  });
});
