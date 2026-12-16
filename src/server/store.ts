import fs from 'fs';
import path from 'path';
import type {
  CashClosureHistoryItem,
  CashClosuresHistoryResponse,
  CashLedgerEntry,
  CashSession,
  ERPState,
  PlanCode,
  SmsGatewayConfig,
  SmsMessageLog,
  StaffLeaveRequest,
  Station,
  SubscriptionPlanConfig,
  TicketStatus,
  UserRole,
  VehicleCategory,
  WashBay,
  Washer,
  WashTicket,
  WeeklyShiftAssignment,
} from '../types/erp.ts';
import { addDaysISO, generateWeeklyRotationForStation, getMondayISO } from './planning.ts';
import { authMode } from './auth.ts';
import {
  createDefaultSmsConfig,
  renderVehicleReadySms,
  simulateIvorianSmsDispatch,
} from './smsGateway.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = process.env.ERP_DATA_FILE || path.join(DATA_DIR, authMode() === 'supabase' ? 'washflow-production-state.json' : 'washflow-v2-state.json');

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

function daysAgoAtHour(days: number, hour: number, minute = 15): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function recalculateSessionFromLedger(
  session: CashSession,
  ledger: CashLedgerEntry[]
): CashSession {
  let opening = 0;
  let cashIn = 0;
  let cashOut = 0;
  let refunds = 0;

  for (const e of ledger) {
    if (e.sessionId !== session.id) continue;
    switch (e.entryType) {
      case 'OPENING_FLOAT':
        opening += e.amountFCFA;
        break;
      case 'PAYMENT_IN':
        cashIn += e.amountFCFA;
        break;
      case 'EXPENSE_OUT':
        cashOut += e.amountFCFA;
        break;
      case 'REFUND_OUT':
        refunds += e.amountFCFA;
        break;
      case 'COMPENSATION_ADJUSTMENT':
        if (e.direction === 'IN') cashIn += e.amountFCFA;
        else cashOut += e.amountFCFA;
        break;
    }
  }

  session.openingFloatFCFA = opening;
  session.totalCashInFCFA = cashIn;
  session.totalCashOutFCFA = cashOut;
  session.totalRefundsFCFA = refunds;
  session.expectedCashFCFA = opening + cashIn - cashOut - refunds;
  if (typeof session.countedCashFCFA === 'number') {
    session.varianceFCFA = session.countedCashFCFA - session.expectedCashFCFA;
  }
  return session;
}

export function createInitialState(): ERPState {
  const nowIso = new Date().toISOString();
  const plans: SubscriptionPlanConfig[] = [
    {
      code: 'STARTER',
      name: 'Starter Station',
      description: '1 station, gestion baies & caisse espèces irréversible.',
      monthlyPriceFCFA: 35000,
      entitlements: {
        maxStations: 1,
        maxUsers: 5,
        allowCrossStationAnalytics: false,
        allowInventoryModule: true,
        allowLoyaltyCRM: false,
        allowCompensatingRefunds: true,
      },
      updatedAt: nowIso,
    },
    {
      code: 'BUSINESS',
      name: 'Business Réseau',
      description: 'Jusqu’à 3 stations, CRM fidélité et gestion avancée des stocks.',
      monthlyPriceFCFA: 75000,
      entitlements: {
        maxStations: 3,
        maxUsers: 18,
        allowCrossStationAnalytics: true,
        allowInventoryModule: true,
        allowLoyaltyCRM: true,
        allowCompensatingRefunds: true,
      },
      updatedAt: nowIso,
    },
    {
      code: 'ENTERPRISE',
      name: 'Enterprise Multi-Sites',
      description: 'Jusqu’à 15 stations, comparatif consolidé temps réel & audit complet.',
      monthlyPriceFCFA: 160000,
      entitlements: {
        maxStations: 15,
        maxUsers: 100,
        allowCrossStationAnalytics: true,
        allowInventoryModule: true,
        allowLoyaltyCRM: true,
        allowCompensatingRefunds: true,
      },
      updatedAt: nowIso,
    },
  ];

  const nextMonth = new Date();
  nextMonth.setDate(nextMonth.getDate() + 28);

  const tenants: ERPState['tenants'] = [
    {
      id: 'tenant-lagunes',
      name: 'Lagunes Auto Clean CI',
      slug: 'lagunes-auto-clean',
      planCode: 'ENTERPRISE',
      status: 'ACTIVE',
      ownerEmail: 'direction@lagunesclean.ci',
      subscriptionEndsAt: nextMonth.toISOString(),
      createdAt: daysAgoAtHour(45, 9, 0),
    },
    {
      id: 'tenant-bouake',
      name: 'Baoulé Express Wash',
      slug: 'baoule-express-wash',
      planCode: 'BUSINESS',
      status: 'ACTIVE',
      ownerEmail: 'gerant@baoulewash.ci',
      subscriptionEndsAt: nextMonth.toISOString(),
      createdAt: daysAgoAtHour(20, 10, 0),
    },
  ];

  const stations: Station[] = [
    { id: 'st-cocody', tenantId: 'tenant-lagunes', code: 'COC-01', name: 'Cocody Riviera 2', commune: 'Cocody · Abidjan', isActive: true, createdAt: daysAgoAtHour(45, 9, 0) },
    { id: 'st-marcory', tenantId: 'tenant-lagunes', code: 'MAR-02', name: 'Marcory Zone 4', commune: 'Marcory · Abidjan', isActive: true, createdAt: daysAgoAtHour(40, 9, 0) },
    { id: 'st-plateau', tenantId: 'tenant-lagunes', code: 'PLA-03', name: 'Plateau Indénié', commune: 'Plateau · Abidjan', isActive: true, createdAt: daysAgoAtHour(35, 9, 0) },
    { id: 'st-yopougon', tenantId: 'tenant-lagunes', code: 'YOP-04', name: 'Yopougon Maroc', commune: 'Yopougon · Abidjan', isActive: true, createdAt: daysAgoAtHour(30, 9, 0) },
    { id: 'st-koumassi', tenantId: 'tenant-lagunes', code: 'KOU-05', name: 'Koumassi Remblais', commune: 'Koumassi · Abidjan', isActive: true, createdAt: daysAgoAtHour(20, 9, 0) },
    { id: 'st-bouake-1', tenantId: 'tenant-bouake', code: 'BKE-01', name: 'Bouaké Commerce', commune: 'Centre · Bouaké', isActive: true, createdAt: daysAgoAtHour(20, 10, 0) },
  ];

  const packages: ERPState['packages'] = [
    {
      id: 'pkg-express',
      name: 'Lavage Express',
      description: 'Haute pression carrosserie, mousse active et séchage microfibre',
      durationMinutes: 20,
      commissionRatePercent: 30,
      pricesFCFA: { BERLINE: 2000, SUV_4X4: 3000, PICKUP: 3500, MOTO: 1000, MINICAR: 4500 },
      shampooMl: 90,
      waxMl: 0,
      rimCleanerMl: 40,
    },
    {
      id: 'pkg-complet',
      name: 'Lavage Complet',
      description: 'Extérieur complet, aspiration habitacle, plastiques et vitres',
      durationMinutes: 35,
      commissionRatePercent: 30,
      pricesFCFA: { BERLINE: 3500, SUV_4X4: 5000, PICKUP: 5500, MOTO: 1500, MINICAR: 7000 },
      shampooMl: 130,
      waxMl: 30,
      rimCleanerMl: 60,
    },
    {
      id: 'pkg-moteur',
      name: 'Moteur & Châssis',
      description: 'Lavage complet + dégraissage compartiment moteur et bas de caisse',
      durationMinutes: 50,
      commissionRatePercent: 32,
      pricesFCFA: { BERLINE: 6000, SUV_4X4: 8000, PICKUP: 9000, MOTO: 2500, MINICAR: 11000 },
      shampooMl: 160,
      waxMl: 40,
      rimCleanerMl: 90,
    },
    {
      id: 'pkg-detailing',
      name: 'Détailing & Cire',
      description: 'Soin intégral, cire brillance carnauba, cuir et brillance pneus',
      durationMinutes: 75,
      commissionRatePercent: 35,
      pricesFCFA: { BERLINE: 10000, SUV_4X4: 14000, PICKUP: 15000, MOTO: 4000, MINICAR: 18000 },
      shampooMl: 200,
      waxMl: 120,
      rimCleanerMl: 100,
    },
  ];

  const options: ERPState['options'] = [
    { id: 'opt-pneus', name: 'Cirage Pneus', priceFCFA: 500 },
    { id: 'opt-clim', name: 'Désinfection Clim', priceFCFA: 2000 },
    { id: 'opt-tapis', name: 'Shampoing Tapis', priceFCFA: 1000 },
    { id: 'opt-parfum', name: 'Parfum Habitacle', priceFCFA: 500 },
  ];

  const bays: WashBay[] = [
    { id: 'bay-coc-1', tenantId: 'tenant-lagunes', stationId: 'st-cocody', name: 'Baie 1', bayType: 'Haute Pression', status: 'OCCUPEE', currentTicketId: 't-coc-live-1' },
    { id: 'bay-coc-2', tenantId: 'tenant-lagunes', stationId: 'st-cocody', name: 'Baie 2', bayType: 'Mousse & Cire', status: 'OCCUPEE', currentTicketId: 't-coc-live-2' },
    { id: 'bay-coc-3', tenantId: 'tenant-lagunes', stationId: 'st-cocody', name: 'Baie 3', bayType: 'Intérieur & Détailing', status: 'LIBRE' },
    { id: 'bay-coc-4', tenantId: 'tenant-lagunes', stationId: 'st-cocody', name: 'Baie 4', bayType: 'Express & Moto', status: 'LIBRE' },

    { id: 'bay-mar-1', tenantId: 'tenant-lagunes', stationId: 'st-marcory', name: 'Baie 1', bayType: 'Haute Pression', status: 'OCCUPEE', currentTicketId: 't-mar-live-1' },
    { id: 'bay-mar-2', tenantId: 'tenant-lagunes', stationId: 'st-marcory', name: 'Baie 2', bayType: 'Détailing VIP', status: 'LIBRE' },
    { id: 'bay-mar-3', tenantId: 'tenant-lagunes', stationId: 'st-marcory', name: 'Baie 3', bayType: 'Express', status: 'LIBRE' },

    { id: 'bay-pla-1', tenantId: 'tenant-lagunes', stationId: 'st-plateau', name: 'Baie 1', bayType: 'Berline & SUV', status: 'LIBRE' },
    { id: 'bay-pla-2', tenantId: 'tenant-lagunes', stationId: 'st-plateau', name: 'Baie 2', bayType: 'Express Bureau', status: 'LIBRE' },
    { id: 'bay-pla-3', tenantId: 'tenant-lagunes', stationId: 'st-plateau', name: 'Baie 3', bayType: 'Détailing', status: 'LIBRE' },

    { id: 'bay-yop-1', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', name: 'Baie 1', bayType: 'Haute Pression', status: 'LIBRE' },
    { id: 'bay-yop-2', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', name: 'Baie 2', bayType: 'Transport & Pick-Up', status: 'LIBRE' },
    { id: 'bay-yop-3', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', name: 'Baie 3', bayType: 'Express', status: 'LIBRE' },
    { id: 'bay-yop-4', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', name: 'Baie 4', bayType: 'Moto & Tricycle', status: 'LIBRE' },

    { id: 'bay-kou-1', tenantId: 'tenant-lagunes', stationId: 'st-koumassi', name: 'Baie 1', bayType: 'Haute Pression', status: 'LIBRE' },
    { id: 'bay-kou-2', tenantId: 'tenant-lagunes', stationId: 'st-koumassi', name: 'Baie 2', bayType: 'Moteur & Châssis', status: 'LIBRE' },

    { id: 'bay-bke-1', tenantId: 'tenant-bouake', stationId: 'st-bouake-1', name: 'Baie 1', bayType: 'Haute Pression', status: 'LIBRE' },
    { id: 'bay-bke-2', tenantId: 'tenant-bouake', stationId: 'st-bouake-1', name: 'Baie 2', bayType: 'Complet', status: 'LIBRE' },
  ];

  const washers: Washer[] = [
    { id: 'w-coc-1', tenantId: 'tenant-lagunes', stationId: 'st-cocody', fullName: 'Kouassi Yao', phone: '+225 07 48 12 90 11', specialty: 'Détailing & Cire', status: 'EN_POSTE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
    { id: 'w-coc-2', tenantId: 'tenant-lagunes', stationId: 'st-cocody', fullName: 'Koné Ibrahim', phone: '+225 05 64 33 18 02', specialty: 'Haute Pression', status: 'EN_POSTE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_B' },
    { id: 'w-coc-3', tenantId: 'tenant-lagunes', stationId: 'st-cocody', fullName: 'Bamba Moussa', phone: '+225 01 42 77 54 19', specialty: 'Moteur & Châssis', status: 'DISPONIBLE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_A' },
    { id: 'w-mar-1', tenantId: 'tenant-lagunes', stationId: 'st-marcory', fullName: 'Traoré Seydou', phone: '+225 07 89 20 41 65', specialty: 'Détailing VIP', status: 'EN_POSTE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
    { id: 'w-mar-2', tenantId: 'tenant-lagunes', stationId: 'st-marcory', fullName: 'Coulibaly Aziz', phone: '+225 05 71 22 09 18', specialty: 'Lavage Complet', status: 'DISPONIBLE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_B' },
    { id: 'w-pla-1', tenantId: 'tenant-lagunes', stationId: 'st-plateau', fullName: 'N’Dri Éric', phone: '+225 07 32 45 90 12', specialty: 'Express Berline', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'POLYVALENT' },
    { id: 'w-yop-1', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', fullName: 'Gnahoré Kevin', phone: '+225 05 19 66 80 34', specialty: 'Pick-Up & Transport', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
    { id: 'w-yop-2', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', fullName: 'Touré Mamadou', phone: '+225 01 55 30 74 22', specialty: 'Express & Moto', status: 'DISPONIBLE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_B' },
    { id: 'w-kou-1', tenantId: 'tenant-lagunes', stationId: 'st-koumassi', fullName: 'Aka Martial', phone: '+225 07 14 88 63 01', specialty: 'Moteur & Châssis', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'POLYVALENT' },
    { id: 'w-bke-1', tenantId: 'tenant-bouake', stationId: 'st-bouake-1', fullName: 'Ouattara Lassina', phone: '+225 07 60 11 45 89', specialty: 'Polyvalent', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'POLYVALENT' },
  ];

  // Build open sessions for today + archived closed daily sessions for past days
  const archivedSpecs: Array<{
    stationId: string;
    tenantId: string;
    days: number;
    openedBy: string;
    closedBy: string;
    openingFloatFCFA: number;
    varianceFCFA: number;
  }> = [
    { stationId: 'st-cocody', tenantId: 'tenant-lagunes', days: 5, openedBy: 'Caissier Cocody', closedBy: 'Gérant Cocody', openingFloatFCFA: 25000, varianceFCFA: 0 },
    { stationId: 'st-cocody', tenantId: 'tenant-lagunes', days: 4, openedBy: 'Caissier Cocody', closedBy: 'Gérant Cocody', openingFloatFCFA: 25000, varianceFCFA: -500 },
    { stationId: 'st-cocody', tenantId: 'tenant-lagunes', days: 3, openedBy: 'Caissier Cocody', closedBy: 'Manager Cocody', openingFloatFCFA: 25000, varianceFCFA: 0 },
    { stationId: 'st-cocody', tenantId: 'tenant-lagunes', days: 2, openedBy: 'Caissier Cocody', closedBy: 'Gérant Cocody', openingFloatFCFA: 25000, varianceFCFA: 500 },
    { stationId: 'st-cocody', tenantId: 'tenant-lagunes', days: 1, openedBy: 'Caissier Cocody', closedBy: 'Gérant Cocody', openingFloatFCFA: 25000, varianceFCFA: 0 },
    { stationId: 'st-marcory', tenantId: 'tenant-lagunes', days: 2, openedBy: 'Caissier Marcory', closedBy: 'Manager Marcory', openingFloatFCFA: 25000, varianceFCFA: 0 },
    { stationId: 'st-marcory', tenantId: 'tenant-lagunes', days: 1, openedBy: 'Caissier Marcory', closedBy: 'Manager Marcory', openingFloatFCFA: 25000, varianceFCFA: -500 },
    { stationId: 'st-plateau', tenantId: 'tenant-lagunes', days: 1, openedBy: 'Caissier Plateau', closedBy: 'Manager Plateau', openingFloatFCFA: 20000, varianceFCFA: 0 },
    { stationId: 'st-yopougon', tenantId: 'tenant-lagunes', days: 1, openedBy: 'Caissier Yopougon', closedBy: 'Manager Yopougon', openingFloatFCFA: 20000, varianceFCFA: 0 },
    { stationId: 'st-bouake-1', tenantId: 'tenant-bouake', days: 1, openedBy: 'Caissier Bouaké', closedBy: 'Gérant Bouaké', openingFloatFCFA: 15000, varianceFCFA: 0 },
  ];

  const cashSessionsRaw: CashSession[] = [
    { id: 'sess-coc-today', tenantId: 'tenant-lagunes', stationId: 'st-cocody', openedAt: daysAgoAtHour(0, 7, 30), openingFloatFCFA: 25000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 25000, openedBy: 'Caissier Cocody', status: 'OUVERTE' },
    { id: 'sess-mar-today', tenantId: 'tenant-lagunes', stationId: 'st-marcory', openedAt: daysAgoAtHour(0, 7, 45), openingFloatFCFA: 25000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 25000, openedBy: 'Caissier Marcory', status: 'OUVERTE' },
    { id: 'sess-pla-today', tenantId: 'tenant-lagunes', stationId: 'st-plateau', openedAt: daysAgoAtHour(0, 8, 0), openingFloatFCFA: 20000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 20000, openedBy: 'Caissier Plateau', status: 'OUVERTE' },
    { id: 'sess-yop-today', tenantId: 'tenant-lagunes', stationId: 'st-yopougon', openedAt: daysAgoAtHour(0, 7, 15), openingFloatFCFA: 20000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 20000, openedBy: 'Caissier Yopougon', status: 'OUVERTE' },
    { id: 'sess-kou-today', tenantId: 'tenant-lagunes', stationId: 'st-koumassi', openedAt: daysAgoAtHour(0, 8, 10), openingFloatFCFA: 15000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 15000, openedBy: 'Caissier Koumassi', status: 'OUVERTE' },
    { id: 'sess-bke-today', tenantId: 'tenant-bouake', stationId: 'st-bouake-1', openedAt: daysAgoAtHour(0, 8, 0), openingFloatFCFA: 15000, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0, expectedCashFCFA: 15000, openedBy: 'Caissier Bouaké', status: 'OUVERTE' },
    ...archivedSpecs.map((a) => ({
      id: `sess-arch-${a.stationId}-${a.days}`,
      tenantId: a.tenantId,
      stationId: a.stationId,
      openedAt: daysAgoAtHour(a.days, 7, 30),
      closedAt: daysAgoAtHour(a.days, 20, 15),
      openingFloatFCFA: a.openingFloatFCFA,
      totalCashInFCFA: 0,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: a.openingFloatFCFA,
      openedBy: a.openedBy,
      closedBy: a.closedBy,
      status: 'CLOTUREE' as const,
    })),
  ];

  const cashLedger: CashLedgerEntry[] = cashSessionsRaw.map((s) => ({
    id: `led-open-${s.id}`,
    tenantId: s.tenantId,
    stationId: s.stationId,
    sessionId: s.id,
    entryType: 'OPENING_FLOAT',
    direction: 'IN',
    amountFCFA: s.openingFloatFCFA,
    cashReceivedFCFA: s.openingFloatFCFA,
    changeReturnedFCFA: 0,
    reason: 'Ouverture de caisse espèces (Fond initial)',
    idempotencyKey: `seed-open-${s.id}`,
    operatorName: s.openedBy,
    createdAt: s.openedAt,
  }));

  const sessionMapByStation: Record<string, string> = {
    'st-cocody': 'sess-coc-today',
    'st-marcory': 'sess-mar-today',
    'st-plateau': 'sess-pla-today',
    'st-yopougon': 'sess-yop-today',
    'st-koumassi': 'sess-kou-today',
    'st-bouake-1': 'sess-bke-today',
  };

  const histSpecs: Array<{
    tenantId: string;
    stationId: string;
    days: number;
    hour: number;
    plate: string;
    model: string;
    cat: VehicleCategory;
    client: string;
    pkgIdx: number;
    washerId: string;
    opts?: number;
  }> = [
    // Cocody historical + today
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 5, hour: 10, plate: 'AA-482-CI', model: 'Toyota RAV4', cat: 'SUV_4X4', client: 'M. Diallo', pkgIdx: 3, washerId: 'w-coc-1', opts: 500 },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 4, hour: 11, plate: '1942 HG 01', model: 'Hyundai Elantra', cat: 'BERLINE', client: 'Mme Kouamé', pkgIdx: 1, washerId: 'w-coc-2' },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 3, hour: 14, plate: 'BB-719-CI', model: 'Mitsubishi L200', cat: 'PICKUP', client: 'Sogebail CI', pkgIdx: 2, washerId: 'w-coc-3', opts: 1000 },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 2, hour: 10, plate: 'KK-129-CI', model: 'Range Rover Evoque', cat: 'SUV_4X4', client: 'Mme Bictogo', pkgIdx: 3, washerId: 'w-coc-1', opts: 2000 },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 1, hour: 15, plate: 'PP-638-CI', model: 'Honda CR-V', cat: 'SUV_4X4', client: 'M. Cissé', pkgIdx: 1, washerId: 'w-coc-2' },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 0, hour: 9, plate: 'SS-904-CI', model: 'Lexus RX350', cat: 'SUV_4X4', client: 'D. Bakayoko', pkgIdx: 3, washerId: 'w-coc-1', opts: 500 },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 0, hour: 11, plate: 'RR-311-CI', model: 'Toyota Yaris', cat: 'BERLINE', client: 'Yango Riviera', pkgIdx: 0, washerId: 'w-coc-2' },
    { tenantId: 'tenant-lagunes', stationId: 'st-cocody', days: 0, hour: 12, plate: 'TT-520-CI', model: 'Toyota Hilux', cat: 'PICKUP', client: 'Génie Civil CI', pkgIdx: 2, washerId: 'w-coc-3' },

    // Marcory Zone 4
    { tenantId: 'tenant-lagunes', stationId: 'st-marcory', days: 2, hour: 11, plate: 'MZ-101-CI', model: 'BMW X5', cat: 'SUV_4X4', client: 'H. Fofana', pkgIdx: 3, washerId: 'w-mar-1' },
    { tenantId: 'tenant-lagunes', stationId: 'st-marcory', days: 1, hour: 16, plate: 'MZ-204-CI', model: 'Peugeot 3008', cat: 'SUV_4X4', client: 'S. Kouassi', pkgIdx: 1, washerId: 'w-mar-2' },
    { tenantId: 'tenant-lagunes', stationId: 'st-marcory', days: 0, hour: 10, plate: 'MZ-440-CI', model: 'Mercedes C300', cat: 'BERLINE', client: 'A. Diomandé', pkgIdx: 3, washerId: 'w-mar-1', opts: 2000 },
    { tenantId: 'tenant-lagunes', stationId: 'st-marcory', days: 0, hour: 12, plate: 'MZ-512-CI', model: 'Ford Ranger', cat: 'PICKUP', client: 'Port Autonome', pkgIdx: 2, washerId: 'w-mar-2' },

    // Plateau Indénié
    { tenantId: 'tenant-lagunes', stationId: 'st-plateau', days: 1, hour: 10, plate: 'PL-808-CI', model: 'Toyota Camry', cat: 'BERLINE', client: 'Cabinet Yéo', pkgIdx: 1, washerId: 'w-pla-1' },
    { tenantId: 'tenant-lagunes', stationId: 'st-plateau', days: 0, hour: 9, plate: 'PL-303-CI', model: 'Kia Sportage', cat: 'SUV_4X4', client: 'Banque Atlantique', pkgIdx: 1, washerId: 'w-pla-1' },
    { tenantId: 'tenant-lagunes', stationId: 'st-plateau', days: 0, hour: 11, plate: 'PL-915-CI', model: 'Hyundai Sonata', cat: 'BERLINE', client: 'Me Konan', pkgIdx: 0, washerId: 'w-pla-1' },

    // Yopougon Maroc
    { tenantId: 'tenant-lagunes', stationId: 'st-yopougon', days: 1, hour: 13, plate: 'YP-771-CI', model: 'Toyota Hiace', cat: 'MINICAR', client: 'Transport Yop', pkgIdx: 0, washerId: 'w-yop-1' },
    { tenantId: 'tenant-lagunes', stationId: 'st-yopougon', days: 0, hour: 8, plate: 'YP-112-CI', model: 'TVS Apache', cat: 'MOTO', client: 'Livreur Express', pkgIdx: 0, washerId: 'w-yop-2' },
    { tenantId: 'tenant-lagunes', stationId: 'st-yopougon', days: 0, hour: 10, plate: 'YP-650-CI', model: 'Nissan Navara', cat: 'PICKUP', client: 'Zone Industrielle', pkgIdx: 2, washerId: 'w-yop-1' },

    // Koumassi Remblais
    { tenantId: 'tenant-lagunes', stationId: 'st-koumassi', days: 0, hour: 9, plate: 'KM-402-CI', model: 'Renault Duster', cat: 'SUV_4X4', client: 'K. Zadi', pkgIdx: 1, washerId: 'w-kou-1' },

    // Tenant 2: Bouaké
    { tenantId: 'tenant-bouake', stationId: 'st-bouake-1', days: 0, hour: 10, plate: 'BK-220-CI', model: 'Toyota Corolla', cat: 'BERLINE', client: 'M. Koné', pkgIdx: 1, washerId: 'w-bke-1' },
  ];

  const paidTickets: WashTicket[] = [];
  histSpecs.forEach((spec, idx) => {
    const pkg = packages[spec.pkgIdx];
    const base = pkg.pricesFCFA[spec.cat];
    const optsPrice = spec.opts ?? 0;
    const total = base + optsPrice;
    const createdAt = daysAgoAtHour(spec.days, spec.hour, 5);
    const startedAt = daysAgoAtHour(spec.days, spec.hour, 8);
    const paidAt = daysAgoAtHour(spec.days, spec.hour, 40);
    const ticketId = `t-hist-${idx + 1}`;
    const received = Math.ceil(total / 5000) * 5000;
    const ticketNumber = `WF-${String(2010 + idx).padStart(4, '0')}`;

    paidTickets.push({
      id: ticketId,
      tenantId: spec.tenantId,
      stationId: spec.stationId,
      ticketNumber,
      licensePlate: spec.plate,
      vehicleModel: spec.model,
      category: spec.cat,
      clientName: spec.client,
      clientPhone: '+225 07 00 00 00 00',
      packageId: pkg.id,
      packageName: pkg.name,
      extraOptions: optsPrice > 0 ? ['Cirage Pneus'] : [],
      washerId: spec.washerId,
      status: 'PAYE_ESPECES',
      basePriceFCFA: base,
      optionsPriceFCFA: optsPrice,
      discountFCFA: 0,
      totalFCFA: total,
      isLoyaltyFree: false,
      washerCommissionFCFA: Math.round((total * pkg.commissionRatePercent) / 100),
      idempotencyKey: `seed-ticket-${idx}`,
      createdAt,
      startedAt,
      paidAt,
    });

    const sessionId =
      spec.days === 0 ? sessionMapByStation[spec.stationId] : `sess-arch-${spec.stationId}-${spec.days}`;

    cashLedger.push({
      id: `led-pay-${ticketId}`,
      tenantId: spec.tenantId,
      stationId: spec.stationId,
      sessionId,
      ticketId,
      entryType: 'PAYMENT_IN',
      direction: 'IN',
      amountFCFA: total,
      cashReceivedFCFA: received,
      changeReturnedFCFA: received - total,
      reason: `Encaissement espèces ${ticketNumber} (${spec.plate})`,
      idempotencyKey: `seed-pay-${ticketId}`,
      operatorName: 'Caissier Station',
      createdAt: paidAt,
    });
  });

  // Add today's realistic expenses in ledger
  cashLedger.push(
    {
      id: 'led-exp-coc-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: 'sess-coc-today',
      expenseCategory: 'CARBURANT_GROUPE',
      entryType: 'EXPENSE_OUT',
      direction: 'OUT',
      amountFCFA: 10500,
      cashReceivedFCFA: 0,
      changeReturnedFCFA: 0,
      reason: 'Gasoil groupe électrogène (15L)',
      idempotencyKey: 'seed-exp-coc-1',
      operatorName: 'Gérant Cocody',
      createdAt: hoursAgo(2.5),
    },
    {
      id: 'led-exp-coc-2',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: 'sess-coc-today',
      expenseCategory: 'AVANCE_LAVEUR',
      washerId: 'w-coc-1',
      entryType: 'EXPENSE_OUT',
      direction: 'OUT',
      amountFCFA: 2000,
      cashReceivedFCFA: 0,
      changeReturnedFCFA: 0,
      reason: 'Avance espèces — Kouassi Yao',
      idempotencyKey: 'seed-exp-coc-2',
      operatorName: 'Caissier Cocody',
      createdAt: hoursAgo(1.5),
    }
  );

  // Active live tickets
  const activeTickets: WashTicket[] = [
    {
      id: 't-coc-live-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      ticketNumber: 'WF-2050',
      licensePlate: 'AA-482-CI',
      vehicleModel: 'Toyota RAV4',
      category: 'SUV_4X4',
      clientName: 'M. Diallo',
      clientPhone: '+225 07 58 21 04 90',
      packageId: 'pkg-detailing',
      packageName: 'Détailing & Cire',
      extraOptions: ['Cirage Pneus'],
      bayId: 'bay-coc-1',
      washerId: 'w-coc-1',
      status: 'EN_LAVAGE',
      basePriceFCFA: 14000,
      optionsPriceFCFA: 500,
      discountFCFA: 0,
      totalFCFA: 14500,
      isLoyaltyFree: false,
      washerCommissionFCFA: 5075,
      createdAt: hoursAgo(0.5),
      startedAt: hoursAgo(0.4),
    },
    {
      id: 't-coc-live-2',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      ticketNumber: 'WF-2051',
      licensePlate: 'VV-819-CI',
      vehicleModel: 'Mercedes GLE 350',
      category: 'SUV_4X4',
      clientName: 'O. Sangaré',
      clientPhone: '+225 05 44 19 88 21',
      packageId: 'pkg-complet',
      packageName: 'Lavage Complet',
      extraOptions: ['Désinfection Clim'],
      bayId: 'bay-coc-2',
      washerId: 'w-coc-2',
      status: 'FINITION',
      basePriceFCFA: 5000,
      optionsPriceFCFA: 2000,
      discountFCFA: 0,
      totalFCFA: 7000,
      isLoyaltyFree: false,
      washerCommissionFCFA: 2100,
      createdAt: hoursAgo(0.75),
      startedAt: hoursAgo(0.6),
    },
    {
      id: 't-coc-ready-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      ticketNumber: 'WF-2052',
      licensePlate: '1942 HG 01',
      vehicleModel: 'Hyundai Elantra',
      category: 'BERLINE',
      clientName: 'Mme Kouamé',
      clientPhone: '+225 07 12 45 78 30',
      packageId: 'pkg-complet',
      packageName: 'Lavage Complet',
      extraOptions: ['Cirage Pneus'],
      washerId: 'w-coc-3',
      status: 'PRET_A_ENCAISSER',
      basePriceFCFA: 3500,
      optionsPriceFCFA: 500,
      discountFCFA: 0,
      totalFCFA: 4000,
      isLoyaltyFree: false,
      washerCommissionFCFA: 1200,
      createdAt: hoursAgo(1.0),
      startedAt: hoursAgo(0.9),
    },
    {
      id: 't-mar-live-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-marcory',
      ticketNumber: 'WF-2053',
      licensePlate: 'MZ-900-CI',
      vehicleModel: 'Porsche Cayenne',
      category: 'SUV_4X4',
      clientName: 'F. Kouakou',
      clientPhone: '+225 07 40 21 88 00',
      packageId: 'pkg-detailing',
      packageName: 'Détailing & Cire',
      extraOptions: [],
      bayId: 'bay-mar-1',
      washerId: 'w-mar-1',
      status: 'EN_LAVAGE',
      basePriceFCFA: 14000,
      optionsPriceFCFA: 0,
      discountFCFA: 0,
      totalFCFA: 14000,
      isLoyaltyFree: false,
      washerCommissionFCFA: 4900,
      createdAt: hoursAgo(0.35),
      startedAt: hoursAgo(0.3),
    },
  ];

  // Add realistic historical expenses on past closed days
  cashLedger.push(
    {
      id: 'led-exp-coc-d3',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: 'sess-arch-st-cocody-3',
      expenseCategory: 'EAU_SODECI',
      entryType: 'EXPENSE_OUT',
      direction: 'OUT',
      amountFCFA: 4500,
      cashReceivedFCFA: 0,
      changeReturnedFCFA: 0,
      reason: 'Appointment pression eau & filtre',
      idempotencyKey: 'seed-exp-coc-d3',
      operatorName: 'Manager Cocody',
      createdAt: daysAgoAtHour(3, 17, 10),
    },
    {
      id: 'led-exp-coc-d1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: 'sess-arch-st-cocody-1',
      expenseCategory: 'PRODUITS',
      entryType: 'EXPENSE_OUT',
      direction: 'OUT',
      amountFCFA: 3500,
      cashReceivedFCFA: 0,
      changeReturnedFCFA: 0,
      reason: 'Achat raclettes & gants microfibre',
      idempotencyKey: 'seed-exp-coc-d1',
      operatorName: 'Gérant Cocody',
      createdAt: daysAgoAtHour(1, 18, 5),
    }
  );

  // Recalculate all cash sessions strictly from cashLedger & attach realistic billetage for archived closures
  const archivedVarianceById = new Map(
    archivedSpecs.map((a) => [`sess-arch-${a.stationId}-${a.days}`, a.varianceFCFA])
  );
  const cashSessions = cashSessionsRaw.map((s) => {
    const recalculated = recalculateSessionFromLedger(s, cashLedger);
    if (recalculated.status !== 'CLOTUREE') {
      return recalculated;
    }
    const variance = archivedVarianceById.get(recalculated.id) ?? 0;
    const counted = Math.max(0, recalculated.expectedCashFCFA + variance);
    let rem = counted;
    const b10000 = Math.floor(rem / 10000);
    rem %= 10000;
    const b5000 = Math.floor(rem / 5000);
    rem %= 5000;
    const b2000 = Math.floor(rem / 2000);
    rem %= 2000;
    const b1000 = Math.floor(rem / 1000);
    rem %= 1000;
    const b500 = Math.floor(rem / 500);
    rem %= 500;
    return {
      ...recalculated,
      countedCashFCFA: counted,
      varianceFCFA: counted - recalculated.expectedCashFCFA,
      denominations: {
        b10000,
        b5000,
        b2000,
        b1000,
        b500,
        coins: rem,
      },
    };
  });

  // Station-specific inventory
  const inventory: ERPState['inventory'] = [];
  for (const st of stations) {
    inventory.push(
      { id: `inv-shampoo-${st.id}`, tenantId: st.tenantId, stationId: st.id, sku: 'SHAMPOO', name: 'Shampoing Mousse Active (20L)', unit: 'L', quantityMilli: st.id === 'st-cocody' ? 14200 : 18000, minThresholdMilli: 5000, unitCostFCFA: 1850, updatedAt: hoursAgo(1) },
      { id: `inv-wax-${st.id}`, tenantId: st.tenantId, stationId: st.id, sku: 'WAX', name: 'Cire Brillance Carnauba', unit: 'L', quantityMilli: st.id === 'st-cocody' ? 2400 : 6500, minThresholdMilli: 3000, unitCostFCFA: 4500, updatedAt: hoursAgo(1) },
      { id: `inv-rim-${st.id}`, tenantId: st.tenantId, stationId: st.id, sku: 'RIM', name: 'Nettoyant Jantes & Moteur', unit: 'L', quantityMilli: 8600, minThresholdMilli: 4000, unitCostFCFA: 2600, updatedAt: hoursAgo(1) },
      { id: `inv-micro-${st.id}`, tenantId: st.tenantId, stationId: st.id, sku: 'MICRO', name: 'Chiffons Microfibres Pro', unit: 'u', quantityMilli: 18000, minThresholdMilli: 12000, unitCostFCFA: 900, updatedAt: hoursAgo(3) }
    );
  }

  const customers: ERPState['customers'] = [
    { tenantId: 'tenant-lagunes', licensePlate: 'AA-482-CI', clientName: 'M. Diallo', clientPhone: '+225 07 58 21 04 90', vehicleModel: 'Toyota RAV4', category: 'SUV_4X4', washCount: 9, totalSpentFCFA: 58500, lastVisitAt: hoursAgo(0.5) },
    { tenantId: 'tenant-lagunes', licensePlate: '1942 HG 01', clientName: 'Mme Kouamé', clientPhone: '+225 07 12 45 78 30', vehicleModel: 'Hyundai Elantra', category: 'BERLINE', washCount: 6, totalSpentFCFA: 21500, lastVisitAt: hoursAgo(1.0) },
    { tenantId: 'tenant-lagunes', licensePlate: 'BB-719-CI', clientName: 'Sogebail CI', clientPhone: '+225 05 22 90 11 40', vehicleModel: 'Mitsubishi L200', category: 'PICKUP', washCount: 4, totalSpentFCFA: 38000, lastVisitAt: daysAgoAtHour(3, 14) },
    { tenantId: 'tenant-lagunes', licensePlate: 'KK-129-CI', clientName: 'Mme Bictogo', clientPhone: '+225 07 99 10 34 22', vehicleModel: 'Range Rover Evoque', category: 'SUV_4X4', washCount: 7, totalSpentFCFA: 112000, lastVisitAt: daysAgoAtHour(2, 10) },
    { tenantId: 'tenant-bouake', licensePlate: 'BK-220-CI', clientName: 'M. Koné', clientPhone: '+225 07 11 22 33 44', vehicleModel: 'Toyota Corolla', category: 'BERLINE', washCount: 2, totalSpentFCFA: 7000, lastVisitAt: hoursAgo(2) },
  ];

  const subscriptionPayments: ERPState['subscriptionPayments'] = [
    {
      id: 'subpay-1',
      tenantId: 'tenant-lagunes',
      planCode: 'ENTERPRISE',
      amountFCFA: 160000,
      periodLabel: 'Décembre 2026',
      reference: 'FAC-2026-1201',
      recordedBy: 'SuperAdmin WashFlow',
      paidAt: daysAgoAtHour(2, 11, 0),
    },
    {
      id: 'subpay-2',
      tenantId: 'tenant-bouake',
      planCode: 'BUSINESS',
      amountFCFA: 75000,
      periodLabel: 'Décembre 2026',
      reference: 'FAC-2026-1202',
      recordedBy: 'SuperAdmin WashFlow',
      paidAt: daysAgoAtHour(3, 14, 0),
    },
  ];

  const auditLogs: ERPState['auditLogs'] = [
    {
      id: 'aud-1',
      tenantId: 'tenant-lagunes',
      actorEmail: 'superadmin@washflow.ci',
      actorRole: 'SUPERADMIN',
      action: 'TENANT_SUBSCRIPTION_RECORDED',
      details: 'Paiement manuel Enterprise 160 000 FCFA (FAC-2026-1201)',
      createdAt: daysAgoAtHour(2, 11, 0),
    },
  ];

  const smsConfigs: SmsGatewayConfig[] = [
    createDefaultSmsConfig('tenant-lagunes'),
    createDefaultSmsConfig('tenant-bouake'),
  ];

  const cocodyStation = stations.find((s) => s.id === 'st-cocody')!;
  const marcoryStation = stations.find((s) => s.id === 'st-marcory')!;
  const readyTicketCocody = activeTickets.find((t) => t.id === 't-coc-ready-1')!;
  const histCocody = paidTickets.find((t) => t.stationId === 'st-cocody')!;
  const histMarcory = paidTickets.find((t) => t.stationId === 'st-marcory')!;

  const smsLogs: SmsMessageLog[] = [
    simulateIvorianSmsDispatch({
      config: smsConfigs[0],
      tenantId: 'tenant-lagunes',
      station: cocodyStation,
      recipientPhone: readyTicketCocody.clientPhone,
      clientName: readyTicketCocody.clientName,
      messageBody: renderVehicleReadySms(smsConfigs[0].templateText, {
        clientName: readyTicketCocody.clientName,
        vehicleModel: readyTicketCocody.vehicleModel,
        licensePlate: readyTicketCocody.licensePlate,
        stationName: cocodyStation.name,
        ticketNumber: readyTicketCocody.ticketNumber,
        totalFCFA: readyTicketCocody.totalFCFA,
      }),
      triggerType: 'AUTO_VEHICLE_READY',
      triggeredBy: 'Automate Fin de Lavage',
      ticket: readyTicketCocody,
      forceRandomRoll: 99,
      createdAt: hoursAgo(0.8),
    }),
    simulateIvorianSmsDispatch({
      config: smsConfigs[0],
      tenantId: 'tenant-lagunes',
      station: cocodyStation,
      recipientPhone: '+225 05 22 90 11 40',
      clientName: histCocody.clientName,
      messageBody: renderVehicleReadySms(smsConfigs[0].templateText, {
        clientName: histCocody.clientName,
        vehicleModel: histCocody.vehicleModel,
        licensePlate: histCocody.licensePlate,
        stationName: cocodyStation.name,
        ticketNumber: histCocody.ticketNumber,
        totalFCFA: histCocody.totalFCFA,
      }),
      triggerType: 'AUTO_VEHICLE_READY',
      triggeredBy: 'Automate Fin de Lavage',
      ticket: histCocody,
      forceRandomRoll: 99,
      createdAt: daysAgoAtHour(1, 15, 32),
    }),
    simulateIvorianSmsDispatch({
      config: { ...smsConfigs[0], provider: 'MTN_CI_SMS' },
      tenantId: 'tenant-lagunes',
      station: marcoryStation,
      recipientPhone: '+225 01 44 88 19 05',
      clientName: histMarcory.clientName,
      messageBody: renderVehicleReadySms(smsConfigs[0].templateText, {
        clientName: histMarcory.clientName,
        vehicleModel: histMarcory.vehicleModel,
        licensePlate: histMarcory.licensePlate,
        stationName: marcoryStation.name,
        ticketNumber: histMarcory.ticketNumber,
        totalFCFA: histMarcory.totalFCFA,
      }),
      triggerType: 'AUTO_VEHICLE_READY',
      triggeredBy: 'Automate Fin de Lavage',
      ticket: histMarcory,
      forceRandomRoll: 99,
      createdAt: daysAgoAtHour(1, 16, 25),
    }),
  ];

  const currentMonday = getMondayISO(new Date());
  const nextMonday = addDaysISO(currentMonday, 7);

  const leaveRequests: StaffLeaveRequest[] = [
    {
      id: 'lv-coc-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      washerId: 'w-coc-3',
      leaveType: 'PERMISSION_EXCEPTIONNELLE',
      startDateISO: addDaysISO(currentMonday, 4),
      endDateISO: addDaysISO(currentMonday, 4),
      reason: 'Démarche administrative préfecture Abidjan',
      status: 'APPROUVE',
      reviewedBy: 'Gérant Cocody',
      createdAt: daysAgoAtHour(3, 9, 15),
    },
    {
      id: 'lv-coc-2',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      washerId: 'w-coc-2',
      leaveType: 'CONGE_ANNUEL',
      startDateISO: addDaysISO(nextMonday, 1),
      endDateISO: addDaysISO(nextMonday, 3),
      reason: 'Repos familial fin d’année (3 jours)',
      status: 'EN_ATTENTE',
      createdAt: daysAgoAtHour(1, 14, 20),
    },
    {
      id: 'lv-mar-1',
      tenantId: 'tenant-lagunes',
      stationId: 'st-marcory',
      washerId: 'w-mar-2',
      leaveType: 'REPOS_COMPENSATEUR',
      startDateISO: addDaysISO(currentMonday, 5),
      endDateISO: addDaysISO(currentMonday, 5),
      reason: 'Récupération week-end prolongé',
      status: 'APPROUVE',
      reviewedBy: 'Manager Marcory',
      createdAt: daysAgoAtHour(2, 11, 0),
    },
  ];

  const weeklyShifts: WeeklyShiftAssignment[] = [];
  for (const st of stations) {
    const stWashers = washers.filter((w) => w.stationId === st.id);
    const stApprovedLeaves = leaveRequests.filter(
      (lv) => lv.stationId === st.id && lv.status === 'APPROUVE'
    );
    weeklyShifts.push(
      ...generateWeeklyRotationForStation({
        tenantId: st.tenantId,
        stationId: st.id,
        weekStartISO: currentMonday,
        washers: stWashers,
        approvedLeaves: stApprovedLeaves,
        mode: 'MATIN_SOIR_ALTERNE',
        actorEmail: 'direction@lagunesclean.ci',
        simulateAttendance: true,
      })
    );
  }

  return {
    plans,
    tenants,
    subscriptionPayments,
    stations,
    bays,
    packages,
    options,
    washers,
    tickets: [...activeTickets, ...paidTickets],
    cashSessions,
    cashLedger,
    inventory,
    inventoryConsumptions: [],
    customers,
    auditLogs,
    smsConfigs,
    smsLogs,
    weeklyShifts,
    leaveRequests,
    idempotencyCache: {},
  };
}

export function createProductionState(): ERPState {
  const state = createInitialState();
  state.tenants = []; state.stations = []; state.bays = []; state.washers = []; state.tickets = [];
  state.cashSessions = []; state.cashLedger = []; state.inventory = []; state.inventoryConsumptions = [];
  state.customers = []; state.auditLogs = []; state.smsConfigs = []; state.smsLogs = []; state.weeklyShifts = [];
  state.leaveRequests = []; state.subscriptionPayments = []; state.idempotencyCache = {};
  return state;
}

export function loadERPState(demo = true): ERPState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as ERPState;
      let dirty = false;
      const fresh = createInitialState();

      const hasArchived = parsed.cashSessions?.some((s) => s.id.startsWith('sess-arch-'));
      if (demo && !hasArchived) {
        const existingSessionIds = new Set((parsed.cashSessions ?? []).map((s) => s.id));
        const existingLedgerIds = new Set((parsed.cashLedger ?? []).map((l) => l.id));
        for (const s of fresh.cashSessions) {
          if (s.id.startsWith('sess-arch-') && !existingSessionIds.has(s.id)) {
            parsed.cashSessions.push(s);
          }
        }
        for (const l of fresh.cashLedger) {
          if (l.sessionId.startsWith('sess-arch-') && !existingLedgerIds.has(l.id)) {
            parsed.cashLedger.push(l);
          }
        }
        dirty = true;
      }

      if (demo && (!Array.isArray(parsed.smsConfigs) || parsed.smsConfigs.length === 0)) {
        parsed.smsConfigs = fresh.smsConfigs;
        dirty = true;
      }
      if (demo && !Array.isArray(parsed.smsLogs)) {
        parsed.smsLogs = fresh.smsLogs;
        dirty = true;
      }
      if (demo && (!Array.isArray(parsed.weeklyShifts) || parsed.weeklyShifts.length === 0)) {
        parsed.weeklyShifts = fresh.weeklyShifts;
        dirty = true;
      }
      if (demo && !Array.isArray(parsed.leaveRequests)) {
        parsed.leaveRequests = fresh.leaveRequests;
        dirty = true;
      }
      const washerDefaults = new Map(fresh.washers.map((w) => [w.id, w]));
      for (const w of parsed.washers ?? []) {
        if (!w.teamRole) {
          w.teamRole = washerDefaults.get(w.id)?.teamRole ?? 'LAVEUR';
          dirty = true;
        }
        if (!w.rotationGroup) {
          w.rotationGroup = washerDefaults.get(w.id)?.rotationGroup ?? 'EQUIPE_A';
          dirty = true;
        }
      }

      if (!Array.isArray(parsed.smsConfigs)) parsed.smsConfigs = [];
      if (!Array.isArray(parsed.smsLogs)) parsed.smsLogs = [];
      if (!Array.isArray(parsed.weeklyShifts)) parsed.weeklyShifts = [];
      if (!Array.isArray(parsed.leaveRequests)) parsed.leaveRequests = [];
      if (dirty) {
        saveERPState(parsed);
      }
      return parsed;
    }
  } catch (err) {
    console.error('Erreur lecture etat ERP v2:', err);
  }
  const initial = demo ? createInitialState() : createProductionState();
  saveERPState(initial);
  return initial;
}

export function saveERPState(state: ERPState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('Erreur sauvegarde etat ERP v2:', err);
  }
}

export function getTenantAndPlan(state: ERPState, tenantId: string) {
  const tenant = state.tenants.find((t) => t.id === tenantId);
  if (!tenant) {
    throw new Error('Entreprise introuvable.');
  }
  const plan = state.plans.find((p) => p.code === tenant.planCode);
  if (!plan) {
    throw new Error('Plan abonnement introuvable.');
  }
  return { tenant, plan };
}

export function assertTenantActive(state: ERPState, tenantId: string) {
  const { tenant, plan } = getTenantAndPlan(state, tenantId);
  if (tenant.status === 'SUSPENDED') {
    throw new Error('Compte entreprise suspendu par le SuperAdmin. Opération bloquée.');
  }
  return { tenant, plan };
}

export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  const allowed: Record<TicketStatus, TicketStatus[]> = {
    EN_ATTENTE: ['EN_LAVAGE', 'ANNULE'],
    EN_LAVAGE: ['FINITION', 'PRET_A_ENCAISSER', 'ANNULE'],
    FINITION: ['PRET_A_ENCAISSER', 'ANNULE'],
    PRET_A_ENCAISSER: ['PAYE_ESPECES', 'ANNULE'],
    PAYE_ESPECES: [],
    ANNULE: [],
  };
  return allowed[from].includes(to);
}

export function nextTicketNumber(state: ERPState): string {
  const maxNum = state.tickets.reduce((max, t) => {
    const num = parseInt(t.ticketNumber.replace('WF-', ''), 10);
    return Number.isFinite(num) && num > max ? num : max;
  }, 2053);
  return `WF-${maxNum + 1}`;
}

export function appendAuditLog(
  state: ERPState,
  entry: {
    tenantId?: string;
    stationId?: string;
    actorEmail: string;
    actorRole: UserRole;
    action: string;
    details: string;
  }
): void {
  state.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (state.auditLogs.length > 200) {
    state.auditLogs = state.auditLogs.slice(0, 200);
  }
}

export function updatePlanEntitlements(
  state: ERPState,
  planCode: PlanCode,
  monthlyPriceFCFA: number,
  entitlements: SubscriptionPlanConfig['entitlements']
): SubscriptionPlanConfig {
  const plan = state.plans.find((p) => p.code === planCode);
  if (!plan) {
    throw new Error('Plan introuvable.');
  }
  plan.monthlyPriceFCFA = Math.max(0, Math.round(monthlyPriceFCFA));
  plan.entitlements = { ...entitlements };
  plan.updatedAt = new Date().toISOString();
  return plan;
}

export function computeCashClosuresHistory(
  state: ERPState,
  params: {
    tenantId: string;
    stationScope: string | 'ALL';
    dateFrom?: string;
    dateTo?: string;
    statusFilter?: 'ALL' | 'CLOTUREE' | 'OUVERTE';
    onlyVariance?: boolean;
  }
): CashClosuresHistoryResponse {
  const {
    tenantId,
    stationScope,
    dateFrom = '',
    dateTo = '',
    statusFilter = 'ALL',
    onlyVariance = false,
  } = params;

  const isAllStations = stationScope === 'ALL' || !stationScope;
  const stationById = new Map(
    state.stations.filter((s) => s.tenantId === tenantId).map((s) => [s.id, s])
  );

  const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00.000`).getTime() : null;
  const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

  const matchingSessions = state.cashSessions
    .filter((s) => s.tenantId === tenantId)
    .filter((s) => isAllStations || s.stationId === stationScope)
    .filter((s) => statusFilter === 'ALL' || s.status === statusFilter)
    .map((s) => recalculateSessionFromLedger({ ...s }, state.cashLedger))
    .filter((s) => {
      const refIso = s.closedAt ?? s.openedAt;
      const ts = new Date(refIso).getTime();
      if (fromMs !== null && Number.isFinite(fromMs) && ts < fromMs) return false;
      if (toMs !== null && Number.isFinite(toMs) && ts > toMs) return false;
      if (onlyVariance && (s.varianceFCFA ?? 0) === 0) return false;
      return true;
    })
    .sort(
      (a, b) =>
        new Date(b.closedAt ?? b.openedAt).getTime() -
        new Date(a.closedAt ?? a.openedAt).getTime()
    );

  const items: CashClosureHistoryItem[] = matchingSessions.map((session) => {
    const station = stationById.get(session.stationId);
    const entries = state.cashLedger
      .filter((e) => e.tenantId === tenantId && e.sessionId === session.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const paidTicketsCount = entries.filter((e) => e.entryType === 'PAYMENT_IN').length;

    return {
      session,
      stationName: station?.name ?? 'Station',
      stationCode: station?.code ?? 'ST',
      commune: station?.commune ?? '',
      paidTicketsCount,
      entriesCount: entries.length,
      entries,
    };
  });

  const totals = items.reduce(
    (acc, item) => {
      acc.sessionsCount += 1;
      if (item.session.status === 'CLOTUREE') acc.closedCount += 1;
      acc.openingFloatFCFA += item.session.openingFloatFCFA;
      acc.totalCashInFCFA += item.session.totalCashInFCFA;
      acc.totalCashOutFCFA += item.session.totalCashOutFCFA;
      acc.totalRefundsFCFA += item.session.totalRefundsFCFA;
      acc.expectedCashFCFA += item.session.expectedCashFCFA;
      acc.countedCashFCFA +=
        typeof item.session.countedCashFCFA === 'number'
          ? item.session.countedCashFCFA
          : item.session.expectedCashFCFA;
      acc.varianceFCFA += item.session.varianceFCFA ?? 0;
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

  return {
    scope: isAllStations ? 'ALL' : 'station',
    dateFrom,
    dateTo,
    totals,
    items,
  };
}
