import type { TicketStatus, UserRole, VehicleCategory } from './core.ts';

export type SmsGatewayProvider =
  | 'ORANGE_CI_SMS'
  | 'MTN_CI_SMS'
  | 'MOOV_CI_SMS'
  | 'LAFRICAINEMOBILE_CI';

export interface SmsGatewayConfig {
  tenantId: string;
  enabled: boolean;
  provider: SmsGatewayProvider;
  senderId: string;
  templateText: string;
  costPerSmsFCFA: number;
  simulateFailureRatePercent: number;
  updatedAt: string;
}

export interface SmsMessageLog {
  id: string;
  tenantId: string;
  stationId: string;
  ticketId?: string;
  ticketNumber?: string;
  licensePlate?: string;
  clientName: string;
  recipientPhone: string;
  carrierLabel: string;
  provider: SmsGatewayProvider;
  senderId: string;
  messageBody: string;
  triggerType: 'AUTO_VEHICLE_READY' | 'MANUAL_RESEND' | 'GATEWAY_TEST';
  status: 'DELIVERED' | 'FAILED';
  gatewayMessageId: string;
  deliveryReceiptCode: string;
  latencyMs: number;
  costFCFA: number;
  errorReason?: string;
  triggeredBy: string;
  createdAt: string;
}

export type ShiftType =
  | 'MATIN'
  | 'APRES_MIDI'
  | 'JOURNEE'
  | 'REPOS_HEBDO'
  | 'CONGE_ANNUEL'
  | 'ABSENCE_JUSTIFIEE'
  | 'ABSENCE_INJUSTIFIEE';

export type AttendanceState = 'PLANIFIE' | 'PRESENT' | 'EN_RETARD' | 'ABSENT' | 'CONGE';

export interface WeeklyShiftAssignment {
  id: string;
  tenantId: string;
  stationId: string;
  weekStartISO: string;
  dayIndex: number; // 0 = Lundi .. 6 = Dimanche
  dateISO: string;
  washerId: string;
  shiftType: ShiftType;
  attendance: AttendanceState;
  startTime: string;
  endTime: string;
  checkInTime?: string;
  note?: string;
  updatedBy: string;
  updatedAt: string;
}

export type LeaveType =
  | 'CONGE_ANNUEL'
  | 'PERMISSION_EXCEPTIONNELLE'
  | 'MALADIE'
  | 'REPOS_COMPENSATEUR';

export interface StaffLeaveRequest {
  id: string;
  tenantId: string;
  stationId: string;
  washerId: string;
  leaveType: LeaveType;
  startDateISO: string;
  endDateISO: string;
  reason: string;
  status: 'EN_ATTENTE' | 'APPROUVE' | 'REFUSE';
  reviewedBy?: string;
  createdAt: string;
}

export interface WashTicket {
  id: string;
  tenantId: string;
  stationId: string;
  ticketNumber: string;
  licensePlate: string;
  vehicleModel: string;
  category: VehicleCategory;
  clientName: string;
  clientPhone: string;
  packageId: string;
  packageName: string;
  extraOptions: string[];
  bayId?: string;
  washerId?: string;
  status: TicketStatus;
  basePriceFCFA: number;
  optionsPriceFCFA: number;
  discountFCFA: number;
  totalFCFA: number;
  isLoyaltyFree: boolean;
  washerCommissionFCFA: number;
  idempotencyKey?: string;
  createdAt: string;
  startedAt?: string;
  paidAt?: string;
  cancelReason?: string;
}

export interface InventoryItem {
  id: string;
  tenantId: string;
  stationId: string;
  sku: string;
  name: string;
  unit: string;
  quantityMilli: number; // integer milli-units (e.g. 14200 mL = 14.2 L)
  minThresholdMilli: number;
  unitCostFCFA: number; // FCFA per 1 unit (e.g. per Liter or unit)
  updatedAt: string;
}

export interface InventoryConsumption {
  id: string;
  tenantId: string;
  stationId: string;
  ticketId: string;
  inventoryItemId: string;
  quantityMilliDeducted: number;
  costFCFA: number;
  createdAt: string;
}

export interface CustomerLoyalty {
  tenantId: string;
  licensePlate: string;
  clientName: string;
  clientPhone: string;
  vehicleModel: string;
  category: VehicleCategory;
  washCount: number;
  totalSpentFCFA: number;
  lastVisitAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  vehiclePlate?: string;
  vehicleModel?: string;
  category?: string;
  totalSpentFCFA: number;
  washCount: number;
  lastVisitAt?: string;
  createdAt: string;
}

export interface Vehicle {
  id: string;
  customerId?: string;
  licensePlate: string;
  model: string;
  categoryId?: string;
  categoryName?: string;
  isActive: boolean;
  createdAt: string;
}

export interface WashOrder {
  id: string;
  orderNumber: string;
  customerId?: string;
  customerName?: string;
  vehicleId?: string;
  licensePlate: string;
  vehicleModel: string;
  category: string;
  serviceId?: string;
  serviceName?: string;
  basePriceFCFA: number;
  optionsPriceFCFA: number;
  discountFCFA: number;
  totalFCFA: number;
  status: TicketStatus;
  bayId?: string;
  washerId?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId?: string;
  stationId?: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  details: string;
  createdAt: string;
}
