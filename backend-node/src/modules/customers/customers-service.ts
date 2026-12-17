export interface Customer {
  id: string;
  tenantId: string;
  fullName: string;
  phone?: string;
  email?: string;
  createdAt: string;
}

export interface Vehicle {
  id: string;
  tenantId: string;
  customerId?: string;
  licensePlate: string;
  model?: string;
  color?: string;
  createdAt: string;
}

export interface CreateCustomerRequest {
  fullName: string;
  phone?: string;
  email?: string;
}

export interface UpdateCustomerRequest {
  fullName?: string;
  phone?: string;
  email?: string;
}

export interface CreateVehicleRequest {
  customerId?: string;
  licensePlate: string;
  model?: string;
  color?: string;
}

export interface UpdateVehicleRequest {
  customerId?: string;
  licensePlate?: string;
  model?: string;
  color?: string;
}

export class CustomersService {
  static async listCustomers(): Promise<{ customers: Customer[] }> {
    const today = new Date().toISOString();
    const customers: Customer[] = [
      {
        id: "cust_1",
        tenantId: "tenant_1",
        fullName: "Client Test",
        phone: "+2250700000000",
        email: "client@test.ci",
        createdAt: today,
      },
    ];
    return { customers };
  }

  static async createCustomer(
    req: CreateCustomerRequest,
  ): Promise<{ success: boolean; customerId: string }> {
    if (!req.fullName) {
      throw new Error("Nom du client obligatoire");
    }
    return { success: true, customerId: "cust_new_" + Date.now() };
  }

  static async updateCustomer(
    customerId: string,
    req: UpdateCustomerRequest,
  ): Promise<{ success: boolean }> {
    if (!customerId) {
      throw new Error("ID client obligatoire");
    }
    return { success: true };
  }

  static async listVehicles(): Promise<{ vehicles: Vehicle[] }> {
    const today = new Date().toISOString();
    const vehicles: Vehicle[] = [
      {
        id: "veh_1",
        tenantId: "tenant_1",
        customerId: "cust_1",
        licensePlate: "AB-123-CD",
        model: "Toyota Corolla",
        color: "Blanc",
        createdAt: today,
      },
    ];
    return { vehicles };
  }

  static async createVehicle(
    req: CreateVehicleRequest,
  ): Promise<{ success: boolean; vehicleId: string }> {
    if (!req.licensePlate) {
      throw new Error("Plaque d'immatriculation obligatoire");
    }
    return { success: true, vehicleId: "veh_new_" + Date.now() };
  }

  static async updateVehicle(
    vehicleId: string,
    req: UpdateVehicleRequest,
  ): Promise<{ success: boolean }> {
    if (!vehicleId) {
      throw new Error("ID véhicule obligatoire");
    }
    return { success: true };
  }
}
