import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { fetchCashClosuresHistory, type SessionContext } from '../lib/api.ts';
import {
  exportClosuresSummaryCSV,
  exportClosuresSummaryPDF,
  type ReceiptDocumentData,
} from '../lib/receiptExport.ts';
import {
  type CashClosureHistoryItem,
  type CashClosuresHistoryResponse,
  type UserRole,
  type WorkspaceSnapshot,
} from '../types/erp.ts';
import { CashClosuresFilters } from '../features/cash/components/CashClosuresFilters.tsx';
import { CashClosuresKpiStrip } from '../features/cash/components/CashClosuresKpiStrip.tsx';
import { CashClosuresTable } from '../features/cash/components/CashClosuresTable.tsx';

interface CashClosuresHistoryPanelProps {
  workspace: WorkspaceSnapshot;
  sessionCtx: SessionContext;
  actorRole: UserRole;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function aggregateClosureTotals(items: CashClosureHistoryItem[]): CashClosuresHistoryResponse['totals'] {
  return items.reduce(
    (acc, item) => {
      const s = item.session;
      acc.sessionsCount += 1;
      if (s.status === 'CLOTUREE') acc.closedCount += 1;
      acc.openingFloatFCFA += s.openingFloatFCFA;
      acc.totalCashInFCFA += s.totalCashInFCFA;
      acc.totalCashOutFCFA += s.totalCashOutFCFA;
      acc.totalRefundsFCFA += s.totalRefundsFCFA;
      acc.expectedCashFCFA += s.expectedCashFCFA;
      acc.countedCashFCFA += typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
      acc.varianceFCFA += s.varianceFCFA ?? 0;
      return acc;
    },
    {
      sessionsCount: 0,
      closedCount: 0,
      openingFloatFCFA: 0,
      totalCashInFCFA: 0,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: 0,
      countedCashFCFA: 0,
      varianceFCFA: 0,
    }
  );
}

export const CashClosuresHistoryPanel: React.FC<CashClosuresHistoryPanelProps> = ({
  workspace,
  sessionCtx,
  actorRole,
  onOpenReceipt,
}) => {
  const isOnline = useOnlineStatus();
  const canMultiStation = actorRole !== 'CASHIER';

  const [stationFilter, setStationFilter] = useState<string>(
    canMultiStation ? 'ALL' : workspace.activeStationId
  );
  const [dateFrom, setDateFrom] = useState<string>(() => isoDateDaysAgo(30));
  const [dateTo, setDateTo] = useState<string>(() => isoDateDaysAgo(0));
  const [statusFilter, setStatusFilter] = useState<'CLOTUREE' | 'ALL' | 'OUVERTE'>('CLOTUREE');
  const [onlyVariance, setOnlyVariance] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [history, setHistory] = useState<CashClosuresHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState('');

  useEffect(() => {
    if (!canMultiStation) setStationFilter(workspace.activeStationId);
  }, [canMultiStation, workspace.activeStationId]);

  const buildLocalFallback = useCallback((): CashClosuresHistoryResponse => {
    const station = workspace.stations.find((s) => s.id === workspace.activeStationId);
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00.000`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const items: CashClosureHistoryItem[] = workspace.cashSessions
      .filter((s) => statusFilter === 'ALL' || s.status === statusFilter)
      .filter((s) => {
        const ts = new Date(s.closedAt ?? s.openedAt).getTime();
        if (fromMs !== null && Number.isFinite(fromMs) && ts < fromMs) return false;
        if (toMs !== null && Number.isFinite(toMs) && ts > toMs) return false;
        if (onlyVariance && (s.varianceFCFA ?? 0) === 0) return false;
        return true;
      })
      .sort((a, b) => new Date(b.closedAt ?? b.openedAt).getTime() - new Date(a.closedAt ?? a.openedAt).getTime())
      .map((s) => {
        const entries = workspace.cashLedger.filter((e) => e.sessionId === s.id);
        return {
          session: s,
          stationName: station?.name ?? 'Station',
          stationCode: station?.code ?? 'ST',
          commune: station?.commune ?? '',
          paidTicketsCount: entries.filter((e) => e.entryType === 'PAYMENT_IN').length,
          entriesCount: entries.length,
          entries,
        };
      });

    return { scope: 'station', dateFrom, dateTo, totals: aggregateClosureTotals(items), items };
  }, [workspace, dateFrom, dateTo, statusFilter, onlyVariance]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      if (!isOnline) {
        setHistory(buildLocalFallback());
        return;
      }
      const res = await fetchCashClosuresHistory(sessionCtx, {
        stationId: stationFilter,
        dateFrom,
        dateTo,
        status: statusFilter,
        onlyVariance,
      });
      setHistory(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de charger l’historique des clôtures.');
      setHistory(buildLocalFallback());
    } finally {
      setLoading(false);
    }
  }, [isOnline, sessionCtx, stationFilter, dateFrom, dateTo, statusFilter, onlyVariance, buildLocalFallback]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, workspace.cashSessions.length, workspace.cashLedger.length]);

  const filteredItems = useMemo(() => {
    const items = history?.items ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.stationName.toLowerCase().includes(q) ||
        item.stationCode.toLowerCase().includes(q) ||
        item.session.id.toLowerCase().includes(q) ||
        item.session.openedBy.toLowerCase().includes(q) ||
        (item.session.closedBy ?? '').toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  const filteredTotals = useMemo(() => aggregateClosureTotals(filteredItems), [filteredItems]);

  const exportPayload: CashClosuresHistoryResponse = useMemo(
    () => ({
      scope: stationFilter === 'ALL' ? 'ALL' : 'station',
      dateFrom,
      dateTo,
      totals: filteredTotals,
      items: filteredItems,
    }),
    [stationFilter, dateFrom, dateTo, filteredTotals, filteredItems]
  );

  const scopeLabel = useMemo(() => {
    if (stationFilter === 'ALL') return `Réseau complet (${workspace.stations.length} stations)`;
    const st = workspace.stations.find((s) => s.id === stationFilter);
    return st ? `${st.name} (${st.code})` : 'Station active';
  }, [stationFilter, workspace.stations]);

  const applyDatePreset = (days: number | 'ALL') => {
    if (days === 'ALL') {
      setDateFrom('');
      setDateTo('');
    } else {
      setDateFrom(isoDateDaysAgo(days));
      setDateTo(isoDateDaysAgo(0));
    }
  };

  return (
    <div className="space-y-6">
      <CashClosuresFilters
        stations={workspace.stations}
        canMultiStation={canMultiStation}
        stationFilter={stationFilter}
        onChangeStation={setStationFilter}
        dateFrom={dateFrom}
        onChangeDateFrom={setDateFrom}
        dateTo={dateTo}
        onChangeDateTo={setDateTo}
        statusFilter={statusFilter}
        onChangeStatus={setStatusFilter}
        onlyVariance={onlyVariance}
        onChangeOnlyVariance={setOnlyVariance}
        searchQuery={searchQuery}
        onChangeSearch={setSearchQuery}
        hasItems={filteredItems.length > 0}
        exportNotice={exportNotice}
        onDismissNotice={() => setExportNotice('')}
        errorMsg={errorMsg}
        onApplyPreset={applyDatePreset}
        onResetFilters={() => {
          applyDatePreset('ALL');
          setSearchQuery('');
          setOnlyVariance(false);
        }}
        onExportCSV={() => {
          if (filteredItems.length === 0) return;
          setExportNotice(`Export CSV gérant téléchargé : ${exportClosuresSummaryCSV(exportPayload)}`);
        }}
        onExportPDF={() => {
          if (filteredItems.length === 0) return;
          void exportClosuresSummaryPDF(exportPayload, workspace.tenant.name, scopeLabel).then((file) => {
            setExportNotice(`Récapitulatif PDF gérant téléchargé : ${file}`);
          });
        }}
      />
      <CashClosuresKpiStrip totals={filteredTotals} />
      <CashClosuresTable
        loading={loading}
        items={filteredItems}
        workspace={workspace}
        expandedSessionId={expandedSessionId}
        onToggleExpand={(id) => setExpandedSessionId((prev) => (prev === id ? null : id))}
        onOpenReceipt={onOpenReceipt}
      />
    </div>
  );
};
