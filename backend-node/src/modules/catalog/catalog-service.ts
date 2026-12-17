export interface VehicleCategory {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  basePrice: number;
  createdAt: string;
}

export interface Service {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  price: number;
  duration?: number;
  createdAt: string;
}

export interface CreateVehicleCategoryRequest {
  name: string;
  description?: string;
  basePrice: number;
}

export interface UpdateVehicleCategoryRequest {
  name?: string;
  description?: string;
  basePrice?: number;
}

export interface CreateServiceRequest {
  name: string;
  description?: string;
  price: number;
  duration?: number;
}

export interface UpdateServiceRequest {
  name?: string;
  description?: string;
  price?: number;
  duration?: number;
}

export interface UpdateTariffsRequest {
  tariffs: Array<{
    id?: string;
    name: string;
    price: number;
    category?: string;
  }>;
}

export class CatalogService {
  static async updateTariffs(
    req: UpdateTariffsRequest,
  ): Promise<{ success: boolean }> {
    if (!req.tariffs || req.tariffs.length === 0) {
      throw new Error("Liste des tarifs obligatoire");
    }
    return { success: true };
  }
  static async listVehicleCategories(): Promise<{
    categories: VehicleCategory[];
  }> {
    const today = new Date().toISOString();
    const categories: VehicleCategory[] = [
      {
        id: "vc_1",
        tenantId: "tenant_1",
        name: "Berline",
        description: "Voiture berline standard",
        basePrice: 5000,
        createdAt: today,
      },
    ];
    return { categories };
  }

  static async createVehicleCategory(
    req: CreateVehicleCategoryRequest,
  ): Promise<{ success: boolean; categoryId: string }> {
    if (!req.name) {
      throw new Error("Nom de catégorie obligatoire");
    }
    if (!req.basePrice || req.basePrice <= 0) {
      throw new Error("Prix de base obligatoire");
    }
    return { success: true, categoryId: "vc_new_" + Date.now() };
  }

  static async updateVehicleCategory(
    categoryId: string,
    req: UpdateVehicleCategoryRequest,
  ): Promise<{ success: boolean }> {
    if (!categoryId) {
      throw new Error("ID catégorie obligatoire");
    }
    return { success: true };
  }

  static async listServices(): Promise<{ services: Service[] }> {
    const today = new Date().toISOString();
    const services: Service[] = [
      {
        id: "svc_1",
        tenantId: "tenant_1",
        name: "Lavage extérieur",
        description: "Lavage complet extérieur",
        price: 3000,
        duration: 30,
        createdAt: today,
      },
    ];
    return { services };
  }

  static async createService(
    req: CreateServiceRequest,
  ): Promise<{ success: boolean; serviceId: string }> {
    if (!req.name) {
      throw new Error("Nom du service obligatoire");
    }
    if (!req.price || req.price <= 0) {
      throw new Error("Prix du service obligatoire");
    }
    return { success: true, serviceId: "svc_new_" + Date.now() };
  }

  static async updateService(
    serviceId: string,
    req: UpdateServiceRequest,
  ): Promise<{ success: boolean }> {
    if (!serviceId) {
      throw new Error("ID service obligatoire");
    }
    return { success: true };
  }
}
