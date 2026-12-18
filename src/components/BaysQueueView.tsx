import React, { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import type { ReceiptDocumentData } from '../lib/receiptExport.ts';
import type { BayStatus, TicketStatus, WashTicket, WorkspaceSnapshot } from '../types/erp.ts';
import { BaysGridSection } from '../features/bays/components/BaysGridSection.tsx';
import { QueueAndReadySection } from '../features/bays/components/QueueAndReadySection.tsx';

interface BaysQueueViewProps {
  workspace: WorkspaceSnapshot;
  queuedTicketIds?: Set<string>;
  onNewTicketInBay: (bayId?: string) => void;
  onTransitionStatus: (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string }
  ) => Promise<void>;
  onToggleBayMaintenance: (bayId: string, status: BayStatus) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onSendSms: (ticketId: string) => Promise<void>;
}

export const BaysQueueView: React.FC<BaysQueueViewProps> = ({
  workspace,
  queuedTicketIds,
  onNewTicketInBay,
  onTransitionStatus,
  onToggleBayMaintenance,
  onOpenCheckout,
  onOpenReceipt,
  onSendSms,
}) => {
  const isOnline = useOnlineStatus();
  const [nowMs, setNowMs] = useState(Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [smsBusyId, setSmsBusyId] = useState<string | null>(null);
  const [assignBayMap, setAssignBayMap] = useState<Record<string, string>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleManualSms = async (ticketId: string) => {
    if (!isOnline) return;
    setSmsBusyId(ticketId);
    try {
      await onSendSms(ticketId);
    } catch {
      // The parent displays the API error.
    } finally {
      setSmsBusyId(null);
    }
  };

  const handleTransition = async (
    ticketId: string,
    payload: { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string }
  ) => {
    if (!isOnline) return;
    setBusyId(ticketId);
    try {
      await onTransitionStatus(ticketId, payload);
    } catch {
      // The parent displays the API error.
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <BaysGridSection
        workspace={workspace}
        nowMs={nowMs}
        isOnline={isOnline}
        busyId={busyId}
        smsBusyId={smsBusyId}
        onNewTicketInBay={onNewTicketInBay}
        onTransition={handleTransition}
        onToggleBayMaintenance={onToggleBayMaintenance}
        onOpenReceipt={onOpenReceipt}
        onManualSms={handleManualSms}
      />

      <QueueAndReadySection
        workspace={workspace}
        queuedTicketIds={queuedTicketIds}
        isOnline={isOnline}
        busyId={busyId}
        smsBusyId={smsBusyId}
        assignBayMap={assignBayMap}
        onAssignBayChange={(ticketId, bayId) =>
          setAssignBayMap((prev) => ({ ...prev, [ticketId]: bayId }))
        }
        onNewTicketInBay={onNewTicketInBay}
        onTransition={handleTransition}
        onOpenCheckout={onOpenCheckout}
        onOpenReceipt={onOpenReceipt}
        onManualSms={handleManualSms}
      />
    </div>
  );
};
