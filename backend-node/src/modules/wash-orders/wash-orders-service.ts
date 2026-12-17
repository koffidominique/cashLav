export interface WashOrder {
  id: string;
  tenantId: string;
  stationId: string;
  ticketId?: string;
  customerId?: string;
  vehicleId?: string;
  licensePlate?: string;
  status: string;
  tariffId?: string;
  options?: string[];
  total: number;
  paid: number;
  remaining: number;
  createdAt: string;
}

export interface CreateWashOrderRequest {
  ticketId?: string;
  customerId?: string;
  vehicleId?: string;
  licensePlate?: string;
  tariffId: string;
  options?: string[];
  total: number;
  paid?: number;
}

export interface UpdateWashOrderRequest {
  status?: string;
  bayId?: string;
  washerId?: string;
  tariffId?: string;
  options?: string[];
  total?: number;
  paid?: number;
}

export interface UpdateOrderStatusRequest {
  status: string;
  bayId?: string;
  washerId?: string;
}

export class WashOrdersService {
  static async listWashOrders(): Promise<{ orders: WashOrder[] }> {
    const today = new Date().toISOString();
    const orders: WashOrder[] = [
      {
        id: "wo_1",
        tenantId: "tenant_1",
        stationId: "station_1",
        ticketId: "ticket_1",
        customerId: "cust_1",
        vehicleId: "veh_1",
        licensePlate: "AB-123-CD",
        status: "pending",
        tariffId: "tariff_1",
        options: [],
        total: 5000,
        paid: 0,
        remaining: 5000,
        createdAt: today,
      },
    ];
    return { orders };
  }

  static async createWashOrder(
    req: CreateWashOrderRequest,
  ): Promise<{ success: boolean; orderId: string }> {
    if (!req.tariffId) {
      throw new Error("Tarif obligatoire");
    }
    if (!req.total || req.total <= 0) {
      throw new Error("Montant total obligatoire");
    }
    return { success: true, orderId: "wo_new_" + Date.now() };
  }

  static async updateWashOrder(
    orderId: string,
    req: UpdateWashOrderRequest,
  ): Promise<{ success: boolean }> {
    if (!orderId) {
      throw new Error("ID commande obligatoire");
    }
    return { success: true };
  }

  static async createOrder(
    req: CreateWashOrderRequest,
  ): Promise<{ success: boolean; orderId: string }> {
    return this.createWashOrder(req);
  }

  static async updateOrderStatus(
    orderId: string,
    req: UpdateOrderStatusRequest,
  ): Promise<{ success: boolean }> {
    if (!orderId) {
      throw new Error("ID commande obligatoire");
    }
    if (!req.status) {
      throw new Error("Statut obligatoire");
    }
    return { success: true };
  }
}
