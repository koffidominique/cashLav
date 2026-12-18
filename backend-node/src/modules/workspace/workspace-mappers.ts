import { mapCashSessionRow, mapLedgerRow } from '../cash/cash-errors.js';
type Row = Record<string, unknown>;
const str = (v: unknown) => String(v ?? '');
const num = (v: unknown) => Number(v ?? 0);
const date = (v: unknown) => v ? new Date(v as string | Date).toISOString() : '';
const day = (v: unknown) => v instanceof Date ? v.toISOString().slice(0, 10) : str(v).slice(0, 10);

export function station(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), name: str(r.name), code: str(r.code),
    commune: str(r.commune), phone: str(r.phone), receiptFooter: str(r.receipt_footer),
    defaultOpeningFloatFCFA: r.default_opening_float_fcfa == null ? undefined : num(r.default_opening_float_fcfa),
    isActive: r.is_active === true, createdAt: date(r.created_at) };
}
export function bay(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), name: str(r.name),
    bayType: str(r.bay_type), status: str(r.status), ...(r.current_ticket_id ? { currentTicketId: str(r.current_ticket_id) } : {}) };
}
export function washer(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), fullName: str(r.full_name),
    phone: str(r.phone), specialty: str(r.specialty), status: str(r.status),
    ...(r.team_role ? { teamRole: str(r.team_role) } : {}), ...(r.rotation_group ? { rotationGroup: str(r.rotation_group) } : {}) };
}
export function servicePackage(r: Row) {
  return { id: str(r.id), name: str(r.name), description: str(r.description), durationMinutes: num(r.duration_minutes),
    commissionRatePercent: num(r.commission_rate), pricesFCFA: r.prices_fcfa,
    shampooMl: num(r.shampoo_ml), waxMl: num(r.wax_ml), rimCleanerMl: num(r.rim_cleaner_ml) };
}
export function ticket(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), ticketNumber: str(r.ticket_number),
    licensePlate: str(r.license_plate), vehicleModel: str(r.vehicle_model), category: str(r.category),
    clientName: str(r.client_name), clientPhone: str(r.client_phone), packageId: str(r.package_id), packageName: str(r.package_name),
    extraOptions: r.extra_options ?? [], ...(r.bay_id ? { bayId: str(r.bay_id) } : {}), ...(r.washer_id ? { washerId: str(r.washer_id) } : {}),
    status: str(r.status), basePriceFCFA: num(r.base_price_fcfa), optionsPriceFCFA: num(r.options_price_fcfa),
    discountFCFA: num(r.discount_fcfa), totalFCFA: num(r.total_fcfa), isLoyaltyFree: r.is_loyalty_free === true,
    washerCommissionFCFA: num(r.washer_commission_fcfa), createdAt: date(r.created_at),
    ...(r.started_at ? { startedAt: date(r.started_at) } : {}), ...(r.paid_at ? { paidAt: date(r.paid_at) } : {}) };
}
export function inventory(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), sku: str(r.sku), name: str(r.name), unit: str(r.unit),
    quantityMilli: Math.round(num(r.quantity) * 1000), minThresholdMilli: Math.round(num(r.min_threshold) * 1000),
    unitCostFCFA: num(r.unit_cost_fcfa), updatedAt: date(r.updated_at) };
}
export function customer(r: Row) {
  return { tenantId: str(r.tenant_id), licensePlate: str(r.license_plate), clientName: str(r.client_name),
    clientPhone: str(r.client_phone), vehicleModel: str(r.vehicle_model), category: str(r.category), washCount: num(r.wash_count),
    totalSpentFCFA: num(r.total_spent_fcfa), lastVisitAt: date(r.last_visit_at) };
}
export function shift(r: Row) {
  const dateISO = day(r.shift_date); const d = new Date(`${dateISO}T00:00:00Z`);
  const dayIndex = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dayIndex);
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), weekStartISO: d.toISOString().slice(0,10),
    dayIndex, dateISO, washerId: str(r.washer_id), shiftType: str(r.shift_type), attendance: str(r.status),
    startTime: str(r.start_time), endTime: str(r.end_time), ...(r.check_in_time ? { checkInTime: str(r.check_in_time) } : {}),
    ...(r.note ? { note: str(r.note) } : {}), updatedBy: str(r.updated_by), updatedAt: date(r.updated_at) };
}
export function leave(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id), washerId: str(r.washer_id),
    leaveType: str(r.leave_type), startDateISO: day(r.start_date), endDateISO: day(r.end_date),
    reason: str(r.reason), status: str(r.status), ...(r.reviewed_by ? { reviewedBy: str(r.reviewed_by) } : {}), createdAt: date(r.created_at) };
}
export function smsConfig(r: Row) {
  return { tenantId: str(r.tenant_id), enabled: r.enabled === true, provider: str(r.provider), senderId: str(r.sender_id),
    templateText: str(r.template_text), costPerSmsFCFA: num(r.cost_per_sms_fcfa),
    simulateFailureRatePercent: num(r.simulate_failure_rate_percent), updatedAt: date(r.updated_at) };
}
export function smsLog(r: Row) {
  return { id: str(r.id), tenantId: str(r.tenant_id), stationId: str(r.station_id),
    ...(r.ticket_id ? { ticketId: str(r.ticket_id) } : {}), ...(r.ticket_number ? { ticketNumber: str(r.ticket_number) } : {}),
    ...(r.license_plate ? { licensePlate: str(r.license_plate) } : {}), clientName: str(r.client_name), recipientPhone: str(r.recipient_phone),
    carrierLabel: str(r.carrier_label), provider: str(r.provider), senderId: str(r.sender_id), messageBody: str(r.message_body),
    triggerType: str(r.trigger_type), status: str(r.status), gatewayMessageId: str(r.gateway_message_id),
    deliveryReceiptCode: str(r.delivery_receipt_code), latencyMs: num(r.latency_ms), costFCFA: num(r.cost_fcfa),
    ...(r.error_reason ? { errorReason: str(r.error_reason) } : {}), triggeredBy: str(r.triggered_by), createdAt: date(r.created_at) };
}
export { mapCashSessionRow, mapLedgerRow };
