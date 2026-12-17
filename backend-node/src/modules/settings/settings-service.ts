export interface SMSConfig {
  tenantId: string;
  enabled: boolean;
  provider: string;
  senderId: string;
  templateText: string;
  costPerSMSFcfa: number;
  simulateFailureRatePercent: number;
  updatedAt: string;
}

export interface SMSLog {
  id: string;
  tenantId: string;
  stationId?: string;
  ticketId?: string;
  ticketNumber?: string;
  licensePlate?: string;
  clientName?: string;
  recipientPhone: string;
  carrierLabel?: string;
  provider: string;
  senderId: string;
  messageBody: string;
  triggerType: string;
  status: string;
  gatewayMessageId?: string;
  deliveryReceiptCode?: string;
  latencyMs?: number;
  costFcfa?: number;
  errorReason?: string;
  triggeredBy: string;
  createdAt: string;
}

export interface CompanySettings {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  commune?: string;
  receiptFooter?: string;
  defaultOpeningFloatFcfa?: number;
}

export interface UpdateCompanySettingsRequest {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  commune?: string;
  receiptFooter?: string;
  defaultOpeningFloatFcfa?: number;
}

export interface SettingsCreateBayRequest {
  name: string;
  type: string;
}

export interface SettingsUpdateBayRequest {
  name?: string;
  type?: string;
  status?: string;
}

export interface SettingsUpdateTariffsRequest {
  packageId: string;
  durationMinutes?: number;
  commissionRate?: number;
  pricesFcfa?: Record<string, number>;
}

export interface UpdateSMSConfigRequest {
  enabled?: boolean;
  provider?: string;
  senderId?: string;
  templateText?: string;
  costPerSMSFcfa?: number;
  simulateFailureRatePercent?: number;
}

export interface SendSMSRequest {
  ticketId?: string;
  phone: string;
  message?: string;
}

export class SettingsService {
  static async getSMSConfig(): Promise<SMSConfig> {
    const today = new Date().toISOString();
    return {
      tenantId: "tenant_1",
      enabled: true,
      provider: "ORANGE_CI_SMS",
      senderId: "IVOIREWASH",
      templateText:
        "Bonjour {client}, votre véhicule {modele} - {plaque} est prêt ! Station {station}, Ticket {ticket}, Montant {montant} FCFA",
      costPerSMSFcfa: 25,
      simulateFailureRatePercent: 0,
      updatedAt: today,
    };
  }

  static async updateSMSConfig(
    req: UpdateSMSConfigRequest,
  ): Promise<{ success: boolean }> {
    if (req.templateText && req.templateText.length > 500) {
      throw new Error("Modèle SMS trop long (max 500 caractères)");
    }
    return { success: true };
  }

  static async listSMSLogs(): Promise<{ logs: SMSLog[] }> {
    const today = new Date().toISOString();
    const logs: SMSLog[] = [
      {
        id: "log_1",
        tenantId: "tenant_1",
        stationId: "sta_1",
        ticketId: "tic_1",
        ticketNumber: "TKT-001",
        licensePlate: "AB-123-CD",
        clientName: "Client Test",
        recipientPhone: "+2250700000000",
        carrierLabel: "ORANGE",
        provider: "ORANGE_CI_SMS",
        senderId: "IVOIREWASH",
        messageBody: "Bonjour Client Test, votre véhicule est prêt !",
        triggerType: "AUTO_VEHICLE_READY",
        status: "DELIVERED",
        latencyMs: 250,
        costFcfa: 25,
        triggeredBy: "system",
        createdAt: today,
      },
    ];
    return { logs };
  }

  static async sendSMS(
    req: SendSMSRequest,
  ): Promise<{ success: boolean; logId?: string }> {
    if (!req.phone) {
      throw new Error("Numéro de téléphone obligatoire");
    }
    return { success: true, logId: "log_new_" + Date.now() };
  }

  static async getCompanySettings(): Promise<CompanySettings> {
    return {
      name: "IvoireWash Station",
      email: "contact@ivoirewash.ci",
      phone: "+2250700000000",
      address: "Boulevard de la République",
      commune: "Abidjan",
      receiptFooter: "Merci pour votre visite !",
      defaultOpeningFloatFcfa: 50000,
    };
  }

  static async updateCompanySettings(
    req: UpdateCompanySettingsRequest,
  ): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async createBay(
    req: SettingsCreateBayRequest,
  ): Promise<{ success: boolean; bayId: string }> {
    if (!req.name || !req.type) {
      throw new Error("Nom et type de baie obligatoires");
    }
    return { success: true, bayId: "bay_new_" + Date.now() };
  }

  static async updateBay(
    bayId: string,
    req: SettingsUpdateBayRequest,
  ): Promise<{ success: boolean }> {
    if (!bayId) {
      throw new Error("ID baie obligatoire");
    }
    return { success: true };
  }

  static async updateTariffs(
    req: SettingsUpdateTariffsRequest[],
  ): Promise<{ success: boolean }> {
    if (!req || req.length === 0) {
      throw new Error("Tarifs obligatoires");
    }
    return { success: true };
  }
}
