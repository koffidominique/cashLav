import type { ExpenseCategory, TicketStatus, VehicleCategory } from './core.ts';
import type { AttendanceState, LeaveType, ShiftType, SmsGatewayProvider } from './operations.ts';

export const VEHICLE_CATEGORY_LABELS: Record<VehicleCategory, string> = {
  BERLINE: 'Berline',
  SUV_4X4: 'SUV / 4x4',
  PICKUP: 'Pick-Up',
  MOTO: 'Moto / Tricycle',
  MINICAR: 'Minicar / Transport',
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  EN_ATTENTE: 'En attente',
  EN_LAVAGE: 'En lavage',
  FINITION: 'Finition & Séchage',
  PRET_A_ENCAISSER: 'À encaisser',
  PAYE_ESPECES: 'Payé espèces',
  ANNULE: 'Annulé',
};

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  PRODUITS: 'Produits & Consommables',
  CARBURANT_GROUPE: 'Carburant Groupe',
  EAU_SODECI: 'Eau / SODECI',
  AVANCE_LAVEUR: 'Avance Laveur',
  DIVERS: 'Autres charges',
};

export const SMS_PROVIDER_LABELS: Record<SmsGatewayProvider, string> = {
  ORANGE_CI_SMS: 'Orange SMS Pro CI (api.orange.ci)',
  MTN_CI_SMS: 'MTN Business SMS CI (mtn.ci)',
  MOOV_CI_SMS: 'Moov Africa CI Gateway (moov-africa.ci)',
  LAFRICAINEMOBILE_CI: 'L’Africaine Mobile SMPP Abidjan',
};

export const SHIFT_TYPE_LABELS: Record<ShiftType, string> = {
  MATIN: 'Matin (07h–14h30)',
  APRES_MIDI: 'Après-midi (13h30–21h)',
  JOURNEE: 'Journée (08h–18h)',
  REPOS_HEBDO: 'Repos hebdo',
  CONGE_ANNUEL: 'Congé annuel',
  ABSENCE_JUSTIFIEE: 'Permission / Maladie',
  ABSENCE_INJUSTIFIEE: 'Absence injustifiée',
};

export const ATTENDANCE_STATE_LABELS: Record<AttendanceState, string> = {
  PLANIFIE: 'Planifié',
  PRESENT: 'Présent',
  EN_RETARD: 'En retard',
  ABSENT: 'Absent',
  CONGE: 'Congé / Repos',
};

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  CONGE_ANNUEL: 'Congé annuel',
  PERMISSION_EXCEPTIONNELLE: 'Permission exceptionnelle',
  MALADIE: 'Arrêt maladie',
  REPOS_COMPENSATEUR: 'Repos compensateur',
};

export function formatFCFA(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

export function formatInventoryQty(milli: number, unit: string): string {
  if (unit === 'L') {
    return `${(milli / 1000).toFixed(1)} L`;
  }
  return `${Math.round(milli / 1000)} ${unit}`;
}
