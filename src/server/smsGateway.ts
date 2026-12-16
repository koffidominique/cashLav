import {
  formatFCFA,
  type SmsGatewayConfig,
  type SmsGatewayProvider,
  type SmsMessageLog,
  type Station,
  type WashTicket,
} from '../types/erp.ts';

export const DEFAULT_SMS_TEMPLATE =
  'Bonjour {client}, votre véhicule {modele} ({plaque}) est prêt à la station {station}. Ticket {ticket} · Total : {montant}. Merci de votre confiance !';

export interface CarrierDetectionResult {
  valid: boolean;
  normalizedPhone: string;
  carrierLabel: string;
  errorReason?: string;
}

/**
 * Validates and classifies Côte d'Ivoire mobile/fixed MSISDN according to ARTCI 10-digit numbering:
 * - 07 XX XX XX XX -> Orange CI
 * - 05 XX XX XX XX -> MTN CI
 * - 01 XX XX XX XX -> Moov Africa CI
 * - 21 / 25 / 27   -> Fixe CI
 */
export function detectIvorianCarrier(rawPhone: string): CarrierDetectionResult {
  const trimmed = String(rawPhone || '').trim();
  const digitsOnly = trimmed.replace(/\D+/g, '');
  let localDigits = digitsOnly;
  if (trimmed.startsWith('+') && !trimmed.startsWith('+225')) {
    return { valid: false, normalizedPhone: rawPhone || '+225', carrierLabel: 'Numéro invalide', errorReason: 'Seuls les numéros mobiles Côte d’Ivoire (+225) sont acceptés.' };
  }
  if (localDigits.startsWith('00225')) {
    localDigits = localDigits.slice(5);
  } else if (localDigits.startsWith('225') && localDigits.length === 13) {
    localDigits = localDigits.slice(3);
  }

  if (localDigits.length !== 10) {
    return {
      valid: false,
      normalizedPhone: rawPhone || '+225',
      carrierLabel: 'Numéro invalide',
      errorReason: 'Numéro Côte d’Ivoire incomplet (10 chiffres attendus après +225).',
    };
  }

  const prefix = localDigits.slice(0, 2);
  const carriers: Record<string, string> = { '07': 'Orange CI', '05': 'MTN CI', '01': 'Moov Africa CI' };
  const carrierLabel = carriers[prefix];
  if (!carrierLabel) {
    return { valid: false, normalizedPhone: rawPhone || '+225', carrierLabel: 'Numéro invalide', errorReason: 'Numéro mobile CI invalide : préfixes 01, 05 ou 07 attendus.' };
  }

  const formattedPairs = localDigits.match(/.{1,2}/g)?.join(' ') ?? localDigits;
  return {
    valid: true,
    normalizedPhone: `+225 ${formattedPairs}`,
    carrierLabel,
  };
}

export function renderVehicleReadySms(
  template: string,
  params: {
    clientName: string;
    vehicleModel: string;
    licensePlate: string;
    stationName: string;
    ticketNumber: string;
    totalFCFA: number;
  }
): string {
  const base = template?.trim() || DEFAULT_SMS_TEMPLATE;
  return base
    .replace(/\{client\}/g, params.clientName || 'Client')
    .replace(/\{modele\}/g, params.vehicleModel || 'Véhicule')
    .replace(/\{plaque\}/g, params.licensePlate || '')
    .replace(/\{station\}/g, params.stationName || 'Station')
    .replace(/\{ticket\}/g, params.ticketNumber || '')
    .replace(/\{montant\}/g, formatFCFA(params.totalFCFA));
}

function providerCodePrefix(provider: SmsGatewayProvider): string {
  switch (provider) {
    case 'ORANGE_CI_SMS':
      return 'OCI';
    case 'MTN_CI_SMS':
      return 'MTNCI';
    case 'MOOV_CI_SMS':
      return 'MOOV';
    case 'LAFRICAINEMOBILE_CI':
      return 'AFMOB';
  }
}

export function createDefaultSmsConfig(tenantId: string): SmsGatewayConfig {
  return {
    tenantId,
    enabled: true,
    provider: 'ORANGE_CI_SMS',
    senderId: tenantId === 'tenant-bouake' ? 'BAOULEWASH' : 'IVOIREWASH',
    templateText: DEFAULT_SMS_TEMPLATE,
    costPerSmsFCFA: 25,
    simulateFailureRatePercent: 0,
    updatedAt: new Date().toISOString(),
  };
}

export function simulateIvorianSmsDispatch(params: {
  config: SmsGatewayConfig;
  tenantId: string;
  station: Station;
  recipientPhone: string;
  clientName: string;
  messageBody: string;
  triggerType: SmsMessageLog['triggerType'];
  triggeredBy: string;
  ticket?: Pick<WashTicket, 'id' | 'ticketNumber' | 'licensePlate'>;
  forceRandomRoll?: number; // 0..100 for deterministic testing
  createdAt?: string;
}): SmsMessageLog {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const carrier = detectIvorianCarrier(params.recipientPhone);
  const roll =
    typeof params.forceRandomRoll === 'number' ? params.forceRandomRoll : Math.random() * 100;
  const simulatedCarrierDrop =
    carrier.valid &&
    params.config.simulateFailureRatePercent > 0 &&
    roll < params.config.simulateFailureRatePercent;

  const isSuccess = carrier.valid && !simulatedCarrierDrop;
  const prefix = providerCodePrefix(params.config.provider);
  const dateStamp = createdAt.slice(0, 10).replace(/-/g, '');
  const randomToken = Math.random().toString(36).slice(2, 7).toUpperCase();
  const latencyMs = 190 + Math.floor(Math.random() * 240);

  return {
    id: `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tenantId: params.tenantId,
    stationId: params.station.id,
    ticketId: params.ticket?.id,
    ticketNumber: params.ticket?.ticketNumber,
    licensePlate: params.ticket?.licensePlate,
    clientName: params.clientName || 'Client',
    recipientPhone: carrier.normalizedPhone,
    carrierLabel: carrier.carrierLabel,
    provider: params.config.provider,
    senderId: (params.config.senderId || 'IVOIREWASH').slice(0, 11).toUpperCase(),
    messageBody: params.messageBody.trim(),
    triggerType: params.triggerType,
    status: isSuccess ? 'DELIVERED' : 'FAILED',
    gatewayMessageId: `${prefix}-${dateStamp}-${randomToken}`,
    deliveryReceiptCode: isSuccess
      ? 'DELIVRD'
      : !carrier.valid
        ? 'ERR_INVALID_MSISDN'
        : 'ERR_CARRIER_TIMEOUT',
    latencyMs,
    costFCFA: isSuccess ? Math.max(0, Math.round(params.config.costPerSmsFCFA)) : 0,
    errorReason: isSuccess
      ? undefined
      : carrier.errorReason ||
        'Délai de réponse dépassé sur la passerelle opérateur CI (simulation).',
    triggeredBy: params.triggeredBy,
    createdAt,
  };
}
