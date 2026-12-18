import crypto from 'node:crypto';
import type {
  ExtraOption,
  InventoryItem,
  Permission,
  Role,
  ServicePackage,
  SubscriptionPlanConfig,
} from '../../src/types/erp.ts';

export const DEFAULT_SMS_TEMPLATE =
  'Bonjour {client}, votre véhicule {modele} ({plaque}) est prêt à la station {station}. Ticket {ticket} — Total {montant} FCFA.';

export const ALL_PERMISSIONS: Permission[] = [
  { id: 'perm_cash_open', slug: 'cash.open', name: 'Ouvrir la caisse', description: 'Permet d’ouvrir la session de caisse du jour', category: 'Caisse' },
  { id: 'perm_cash_pay', slug: 'cash.payment', name: 'Encaisser espèces', description: 'Permet d’encaisser un ticket en espèces FCFA', category: 'Caisse' },
  { id: 'perm_cash_ref', slug: 'cash.refund', name: 'Remboursement compensatoire', description: 'Permet d’émettre une écriture compensatoire de remboursement', category: 'Caisse' },
  { id: 'perm_cash_exp', slug: 'cash.expense', name: 'Dépenses caisse', description: 'Permet d’enregistrer une sortie de caisse ou avance', category: 'Caisse' },
  { id: 'perm_cash_cls', slug: 'cash.close', name: 'Clôture Z / billetage', description: 'Permet de clôturer la caisse avec comptage des billets', category: 'Caisse' },
  { id: 'perm_ord_crt', slug: 'order.create', name: 'Créer une commande', description: 'Permet d’enregistrer un nouveau véhicule', category: 'Opérations' },
  { id: 'perm_ord_sts', slug: 'order.status', name: 'Changer le statut ticket', description: 'Permet de faire avancer le véhicule dans les baies', category: 'Opérations' },
  { id: 'perm_wsh_mng', slug: 'washer.manage', name: 'Gérer l’équipe de laveurs', description: 'Permet d’ajouter et de modifier le statut des laveurs', category: 'Équipe' },
  { id: 'perm_inv_mng', slug: 'inventory.manage', name: 'Gérer les stocks', description: 'Permet de réapprovisionner et consommer les produits', category: 'Stocks' },
  { id: 'perm_set_mng', slug: 'settings.manage', name: 'Paramètres entreprise & station', description: 'Permet de modifier les paramètres généraux', category: 'Administration' },
  { id: 'perm_pln_mng', slug: 'planning.manage', name: 'Gérer plannings & congés', description: 'Permet de planifier les rotations et congés', category: 'Équipe' },
  { id: 'perm_mem_mng', slug: 'members.manage', name: 'Gérer les membres & permissions', description: 'Permet de gérer les accès RBAC', category: 'Administration' },
  { id: 'perm_sms_mng', slug: 'sms.manage', name: 'Passerelle SMS', description: 'Permet de configurer et envoyer les SMS clients', category: 'Communication' },
  { id: 'perm_cat_mng', slug: 'catalog.manage', name: 'Catalogue & tarifs', description: 'Permet de modifier les formules, options et tarifs', category: 'Catalogue' },
];

export const DEFAULT_ROLES: Role[] = [
  { id: 'role_owner', name: 'Propriétaire', slug: 'OWNER', isSystem: true, description: 'Accès complet multi-stations et paramètres', createdAt: '2026-01-01T08:00:00.000Z' },
  { id: 'role_manager', name: 'Gérant de station', slug: 'MANAGER', isSystem: true, description: 'Gestion opérationnelle, plannings et stocks', createdAt: '2026-01-01T08:00:00.000Z' },
  { id: 'role_cashier', name: 'Caissier', slug: 'CASHIER', isSystem: true, description: 'Prise de commandes, file d’attente et encaissement FCFA', createdAt: '2026-01-01T08:00:00.000Z' },
];

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function mondayOfCurrentWeekISO(): string {
  const d = new Date();
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function createDefaultPackages(): ServicePackage[] {
  return [
    {
      id: 'pkg_express',
      name: 'Lavage Express',
      description: 'Carrosserie haute pression, mousse active & séchage chamois',
      durationMinutes: 25,
      commissionRatePercent: 30,
      pricesFCFA: { BERLINE: 3000, SUV_4X4: 4500, PICKUP: 5000, MOTO: 1500, MINICAR: 6000 },
      shampooMl: 90,
      waxMl: 0,
      rimCleanerMl: 30,
    },
    {
      id: 'pkg_complet',
      name: 'Lavage Complet',
      description: 'Extérieur + aspiration habitacle, tableau de bord & jantes',
      durationMinutes: 45,
      commissionRatePercent: 35,
      pricesFCFA: { BERLINE: 5000, SUV_4X4: 7000, PICKUP: 8000, MOTO: 2500, MINICAR: 9000 },
      shampooMl: 140,
      waxMl: 40,
      rimCleanerMl: 50,
    },
    {
      id: 'pkg_vip',
      name: 'Formule VIP Céramique',
      description: 'Soin intégral, cire brillante, rénovateur plastiques & parfum habitacle',
      durationMinutes: 75,
      commissionRatePercent: 40,
      pricesFCFA: { BERLINE: 10000, SUV_4X4: 14000, PICKUP: 16000, MOTO: 4500, MINICAR: 18000 },
      shampooMl: 200,
      waxMl: 100,
      rimCleanerMl: 80,
    },
  ];
}

export function createDefaultOptions(): ExtraOption[] {
  return [
    { id: 'opt_moteur', name: 'Nettoyage moteur', priceFCFA: 2500 },
    { id: 'opt_cire', name: 'Cire hydrophobe rapide', priceFCFA: 2000 },
    { id: 'opt_sieges', name: 'Détachage sièges', priceFCFA: 4000 },
    { id: 'opt_clim', name: 'Désinfection climatisation', priceFCFA: 3500 },
  ];
}

export function createDefaultInventory(tenantId: string, stationId: string): InventoryItem[] {
  const now = new Date().toISOString();
  return [
    { id: uid('inv'), tenantId, stationId, sku: 'SHAMP-PRO-20L', name: 'Shampoing Carrosserie Pro', unit: 'L', quantityMilli: 18500, minThresholdMilli: 5000, unitCostFCFA: 2200, updatedAt: now },
    { id: uid('inv'), tenantId, stationId, sku: 'CIRE-BRIL-10L', name: 'Cire Brillance & Protection', unit: 'L', quantityMilli: 7200, minThresholdMilli: 3000, unitCostFCFA: 4500, updatedAt: now },
    { id: uid('inv'), tenantId, stationId, sku: 'JANT-NET-10L', name: 'Nettoyant Jantes Acide Doux', unit: 'L', quantityMilli: 2400, minThresholdMilli: 3000, unitCostFCFA: 3200, updatedAt: now },
    { id: uid('inv'), tenantId, stationId, sku: 'MICROF-LOT', name: 'Chiffons Microfibre Premium', unit: 'pièce', quantityMilli: 24000, minThresholdMilli: 8000, unitCostFCFA: 800, updatedAt: now },
  ];
}

export function createDefaultPlans(daysAgo: (d: number) => string): SubscriptionPlanConfig[] {
  return [
    {
      code: 'STARTER',
      name: 'Starter',
      description: '1 station · file d’attente, baies & caisse espèces FCFA',
      monthlyPriceFCFA: 35000,
      entitlements: { maxStations: 1, maxUsers: 5, allowCrossStationAnalytics: false, allowInventoryModule: false, allowLoyaltyCRM: false, allowCompensatingRefunds: false },
      updatedAt: daysAgo(30),
    },
    {
      code: 'PRO',
      name: 'Pro',
      description: 'Multi-stations · stocks, CRM fidélité 10e lavage & analytique avancée',
      monthlyPriceFCFA: 75000,
      entitlements: { maxStations: 5, maxUsers: 20, allowCrossStationAnalytics: true, allowInventoryModule: true, allowLoyaltyCRM: true, allowCompensatingRefunds: true },
      updatedAt: daysAgo(30),
    },
    {
      code: 'BUSINESS',
      name: 'Business',
      description: 'Réseau jusqu’à 15 stations · RBAC avancé & consolidation',
      monthlyPriceFCFA: 150000,
      entitlements: { maxStations: 15, maxUsers: 60, allowCrossStationAnalytics: true, allowInventoryModule: true, allowLoyaltyCRM: true, allowCompensatingRefunds: true },
      updatedAt: daysAgo(30),
    },
    {
      code: 'ENTERPRISE',
      name: 'Enterprise',
      description: 'Stations illimitées · marque blanche & support prioritaire',
      monthlyPriceFCFA: 280000,
      entitlements: { maxStations: 99, maxUsers: 500, allowCrossStationAnalytics: true, allowInventoryModule: true, allowLoyaltyCRM: true, allowCompensatingRefunds: true },
      updatedAt: daysAgo(30),
    },
  ];
}
