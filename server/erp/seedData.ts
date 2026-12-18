import type {
  AuditLogEntry,
  BusinessVehicleCategory,
  Customer,
  CustomerLoyalty,
  ERPState,
  Service,
  SmsGatewayConfig,
  SmsMessageLog,
  StaffLeaveRequest,
  Station,
  SubscriptionPayment,
  Tenant,
  Vehicle,
  WashBay,
  Washer,
  WeeklyShiftAssignment,
} from '../../src/types/erp.ts';
import type { AuthUserRecord } from './types.ts';
import {
  DEFAULT_SMS_TEMPLATE,
  createDefaultInventory,
  createDefaultOptions,
  createDefaultPackages,
  createDefaultPlans,
  mondayOfCurrentWeekISO,
  todayISO,
} from './seedDefaults.ts';
import { createSeedCashLedger, createSeedCashSessions, createSeedTickets } from './seedTicketsAndCash.ts';

export function createSeedState() {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400_000).toISOString();
  const weekStart = mondayOfCurrentWeekISO();

  const tenantId = 'ten_ivoirewash';
  const staCocody = 'sta_cocody';
  const staMarcory = 'sta_marcory';

  const tenants: Tenant[] = [
    {
      id: tenantId, name: 'IvoireWash Abidjan', slug: 'ivoirewash-abidjan', planCode: 'PRO', status: 'ACTIVE',
      ownerEmail: 'owner@ivoirewash.ci', subscriptionEndsAt: new Date(now.getTime() + 45 * 86400_000).toISOString(),
      createdAt: daysAgo(90), appName: 'WashPilot · IvoireWash',
    },
  ];

  const stations: Station[] = [
    { id: staCocody, tenantId, code: 'ABJ-COC-01', name: 'Cocody Angré', commune: 'Cocody', phone: '+225 07 08 42 10 10', receiptFooter: 'Merci pour votre confiance — Cocody Angré 7e Tranche', defaultOpeningFloatFCFA: 50000, isActive: true, createdAt: daysAgo(90) },
    { id: staMarcory, tenantId, code: 'ABJ-MAR-02', name: 'Marcory Zone 4', commune: 'Marcory', phone: '+225 05 44 21 90 00', receiptFooter: 'IvoireWash Marcory Zone 4 — Rue Paul Langevin', defaultOpeningFloatFCFA: 40000, isActive: true, createdAt: daysAgo(60) },
  ];

  const bays: WashBay[] = [
    { id: 'bay_coc_1', tenantId, stationId: staCocody, name: 'Baie 1 · Haute Pression', bayType: 'STANDARD', status: 'OCCUPEE', currentTicketId: 'tkt_coc_2' },
    { id: 'bay_coc_2', tenantId, stationId: staCocody, name: 'Baie 2 · Mousse & Cire', bayType: 'VIP', status: 'OCCUPEE', currentTicketId: 'tkt_coc_3' },
    { id: 'bay_coc_3', tenantId, stationId: staCocody, name: 'Baie 3 · Finition', bayType: 'FINITION', status: 'LIBRE' },
    { id: 'bay_mar_1', tenantId, stationId: staMarcory, name: 'Baie 1 · Express', bayType: 'STANDARD', status: 'LIBRE' },
    { id: 'bay_mar_2', tenantId, stationId: staMarcory, name: 'Baie 2 · Intégral', bayType: 'VIP', status: 'LIBRE' },
  ];

  const washers: Washer[] = [
    { id: 'wsh_1', tenantId, stationId: staCocody, fullName: 'Kouamé Yao', phone: '+225 07 12 34 56 01', specialty: 'Céramique & Polissage', status: 'EN_POSTE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
    { id: 'wsh_2', tenantId, stationId: staCocody, fullName: 'Moussa Diabaté', phone: '+225 05 98 76 54 02', specialty: 'Lavage Complet & Moteur', status: 'EN_POSTE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_A' },
    { id: 'wsh_3', tenantId, stationId: staCocody, fullName: 'Serge Bamba', phone: '+225 01 45 67 89 03', specialty: 'Express & Jantes', status: 'DISPONIBLE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_B' },
    { id: 'wsh_4', tenantId, stationId: staMarcory, fullName: 'Ibrahim Koné', phone: '+225 07 55 44 33 04', specialty: 'SUV & Pick-up', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
  ];

  const packages = createDefaultPackages();
  const options = createDefaultOptions();
  const customers: CustomerLoyalty[] = [
    { tenantId, licensePlate: 'AA-452-CI', clientName: 'Awa Koné', clientPhone: '+225 07 45 12 88 90', vehicleModel: 'Toyota RAV4', category: 'SUV_4X4', washCount: 9, totalSpentFCFA: 63000, lastVisitAt: hoursAgo(3) },
    { tenantId, licensePlate: 'BC-889-AB', clientName: 'Franck Kouassi', clientPhone: '+225 05 11 22 33 44', vehicleModel: 'Hyundai Tucson', category: 'SUV_4X4', washCount: 4, totalSpentFCFA: 48000, lastVisitAt: hoursAgo(1.2) },
    { tenantId, licensePlate: 'CD-104-CI', clientName: 'Nadia Touré', clientPhone: '+225 07 88 99 00 11', vehicleModel: 'Mercedes Classe C', category: 'BERLINE', washCount: 6, totalSpentFCFA: 32000, lastVisitAt: hoursAgo(0.9) },
    { tenantId, licensePlate: 'EF-320-CI', clientName: 'Jean-Luc Traoré', clientPhone: '+225 01 77 66 55 44', vehicleModel: 'Toyota Hilux', category: 'PICKUP', washCount: 2, totalSpentFCFA: 19500, lastVisitAt: hoursAgo(1.8) },
  ];

  const smsConfigs: SmsGatewayConfig[] = [{
    tenantId, enabled: true, provider: 'ORANGE_CI_SMS', senderId: 'IVOIREWASH',
    templateText: DEFAULT_SMS_TEMPLATE, costPerSmsFCFA: 25, simulateFailureRatePercent: 0, updatedAt: daysAgo(5),
  }];

  const smsLogs: SmsMessageLog[] = [{
    id: 'sms_seed_1', tenantId, stationId: staCocody, ticketId: 'tkt_coc_4', ticketNumber: 'COC-004',
    licensePlate: 'EF-320-CI', clientName: 'Jean-Luc Traoré', recipientPhone: '+225 01 77 66 55 44',
    carrierLabel: 'Moov Africa CI', provider: 'ORANGE_CI_SMS', senderId: 'IVOIREWASH',
    messageBody: 'Bonjour Jean-Luc Traoré, votre véhicule Toyota Hilux (EF-320-CI) est prêt à la station Cocody Angré. Ticket COC-004 — Total 11 500 FCFA.',
    triggerType: 'AUTO_VEHICLE_READY', status: 'DELIVERED', gatewayMessageId: 'gw-ci-90412',
    deliveryReceiptCode: 'DELIVRD', latencyMs: 185, costFCFA: 25, triggeredBy: 'system', createdAt: hoursAgo(1.2),
  }];

  const weeklyShifts: WeeklyShiftAssignment[] = washers.slice(0, 3).map((w, idx) => ({
    id: `shf_seed_${idx + 1}`, tenantId, stationId: staCocody, weekStartISO: weekStart, dayIndex: 0, dateISO: weekStart,
    washerId: w.id, shiftType: idx < 2 ? 'MATIN' : 'APRES_MIDI', attendance: idx < 2 ? 'PRESENT' : 'PLANIFIE',
    startTime: idx < 2 ? '07:00' : '13:30', endTime: idx < 2 ? '14:30' : '21:00',
    updatedBy: 'owner@ivoirewash.ci', updatedAt: hoursAgo(5),
  }));

  const leaveRequests: StaffLeaveRequest[] = [{
    id: 'lv_seed_1', tenantId, stationId: staCocody, washerId: 'wsh_3', leaveType: 'PERMISSION_EXCEPTIONNELLE',
    startDateISO: todayISO(), endDateISO: todayISO(), reason: 'Démarche administrative matinée', status: 'EN_ATTENTE', createdAt: daysAgo(1),
  }];

  const subscriptionPayments: SubscriptionPayment[] = [{
    id: 'subp_1', tenantId, planCode: 'PRO', amountFCFA: 75000, periodLabel: 'Décembre 2026',
    reference: 'OM-CI-202612-881', recordedBy: 'superadmin@ivoirewash.ci', paidAt: daysAgo(15),
  }];

  const auditLogs: AuditLogEntry[] = [{
    id: 'aud_1', tenantId, stationId: staCocody, actorEmail: 'owner@ivoirewash.ci', actorRole: 'OWNER',
    action: 'CASH_REGISTER_OPENED', details: 'Ouverture caisse Cocody Angré avec 50 000 FCFA', createdAt: hoursAgo(5),
  }];

  const state: ERPState = {
    plans: createDefaultPlans(daysAgo),
    tenants,
    subscriptionPayments,
    stations,
    bays,
    packages,
    options,
    washers,
    tickets: createSeedTickets(tenantId, staCocody, staMarcory, hoursAgo),
    cashSessions: createSeedCashSessions(tenantId, staCocody, staMarcory, hoursAgo),
    cashLedger: createSeedCashLedger(tenantId, staCocody, staMarcory, hoursAgo),
    inventory: [...createDefaultInventory(tenantId, staCocody), ...createDefaultInventory(tenantId, staMarcory)],
    inventoryConsumptions: [],
    customers,
    auditLogs,
    smsConfigs,
    smsLogs,
    weeklyShifts,
    leaveRequests,
    idempotencyCache: {},
  };

  const users = new Map<string, AuthUserRecord>([
    ['usr_owner', { id: 'usr_owner', email: 'owner@ivoirewash.ci', password: 'demo123', fullName: 'Konan Kouadio', tenantId, stationId: staCocody, role: 'OWNER', status: 'ACTIVE', createdAt: daysAgo(90) }],
    ['usr_cashier', { id: 'usr_cashier', email: 'caissier@ivoirewash.ci', password: 'demo123', fullName: 'Fatou Diallo', tenantId, stationId: staCocody, role: 'CASHIER', status: 'ACTIVE', createdAt: daysAgo(60) }],
    ['usr_superadmin', { id: 'usr_superadmin', email: 'superadmin@ivoirewash.ci', password: 'admin123', fullName: 'Admin Plateforme', tenantId, stationId: staCocody, role: 'SUPERADMIN', status: 'ACTIVE', createdAt: daysAgo(120) }],
  ]);

  const vehicleCategories = new Map<string, BusinessVehicleCategory[]>([[tenantId, [
    { id: 'vcat_berline', name: 'Berline', slug: 'BERLINE', description: 'Véhicules de tourisme standards', displayOrder: 1, isActive: true, createdAt: daysAgo(90) },
    { id: 'vcat_suv', name: 'SUV / 4x4', slug: 'SUV_4X4', description: 'Tout-terrain et SUV familiaux', displayOrder: 2, isActive: true, createdAt: daysAgo(90) },
    { id: 'vcat_pickup', name: 'Pick-Up', slug: 'PICKUP', description: 'Utilitaires et double cabine', displayOrder: 3, isActive: true, createdAt: daysAgo(90) },
    { id: 'vcat_moto', name: 'Moto / Tricycle', slug: 'MOTO', description: 'Deux-roues et tricycles', displayOrder: 4, isActive: true, createdAt: daysAgo(90) },
    { id: 'vcat_minicar', name: 'Minicar / Transport', slug: 'MINICAR', description: 'Gbaka, minibus et transport', displayOrder: 5, isActive: true, createdAt: daysAgo(90) },
  ]]]);

  const catalogServices = new Map<string, Service[]>([[tenantId, packages.map((p, idx) => ({
    id: p.id, categoryId: 'vcat_berline', categoryName: 'Toutes catégories', name: p.name, description: p.description,
    durationMinutes: p.durationMinutes, commissionRate: p.commissionRatePercent, shampooMl: p.shampooMl,
    waxMl: p.waxMl, rimCleanerMl: p.rimCleanerMl, isActive: true, displayOrder: idx + 1, createdAt: daysAgo(90),
  }))]]);

  const crmCustomers = new Map<string, Customer[]>([[tenantId, customers.map((c, idx) => ({
    id: `cust_${idx + 1}`, name: c.clientName, phone: c.clientPhone, vehiclePlate: c.licensePlate,
    vehicleModel: c.vehicleModel, category: c.category, totalSpentFCFA: c.totalSpentFCFA,
    washCount: c.washCount, lastVisitAt: c.lastVisitAt, createdAt: daysAgo(30),
  }))]]);

  const crmVehicles = new Map<string, Vehicle[]>([[tenantId, customers.map((c, idx) => ({
    id: `veh_${idx + 1}`, customerId: `cust_${idx + 1}`, licensePlate: c.licensePlate, model: c.vehicleModel,
    categoryId: c.category === 'SUV_4X4' ? 'vcat_suv' : c.category === 'PICKUP' ? 'vcat_pickup' : 'vcat_berline',
    categoryName: c.category, isActive: true, createdAt: daysAgo(30),
  }))]]);

  return { state, users, vehicleCategories, catalogServices, crmCustomers, crmVehicles };
}
