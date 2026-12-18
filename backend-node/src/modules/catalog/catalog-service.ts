import type { Database } from '../../config/database.js';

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
  private readonly vehicleCategoriesStore: Map<string, VehicleCategory> = new Map();
  private readonly servicesStore: Map<string, Service> = new Map();

  // Generate a simple ID (replace with UUID or database sequence)
  private static generateId(prefix: string): string {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async listVehicleCategories(): Promise<{ categories: VehicleCategory[] }> {
    const categories = Array.from(this.vehicleCategoriesStore.values());
    return { categories };
  }

  async createVehicleCategory(req: CreateVehicleCategoryRequest): Promise<{ success: boolean; categoryId: string }> {
    const id = CatalogService.generateId('vc');
    const category: VehicleCategory = {
      id,
      tenantId: 'tenant_1',
      name: req.name,
      description: req.description ?? '',
      basePrice: req.basePrice,
      createdAt: new Date().toISOString(),
    };
    this.vehicleCategoriesStore.set(id, category);
    return { success: true, categoryId: id };
  }

  async updateVehicleCategory(categoryId: string, req: UpdateVehicleCategoryRequest): Promise<{ success: boolean }> {
    const category = this.vehicleCategoriesStore.get(categoryId);
    if (!category) return { success: false };
    
    if (req.name !== undefined) category.name = req.name;
    if (req.description !== undefined) category.description = req.description;
    if (req.basePrice !== undefined) category.basePrice = req.basePrice;
    
    return { success: true };
  }

  async listServices(): Promise<{ services: Service[] }> {
    const services = Array.from(this.servicesStore.values());
    return { services };
  }

  async createService(req: CreateServiceRequest): Promise<{ success: boolean; serviceId: string }> {
    const id = CatalogService.generateId('svc');
    const service: Service = {
      id,
      tenantId: 'tenant_1',
      name: req.name,
      description: req.description ?? '',
      price: req.price,
      duration: req.duration ?? 0,
      createdAt: new Date().toISOString(),
    };
    this.servicesStore.set(id, service);
    return { success: true, serviceId: id };
  }

  async updateService(serviceId: string, req: UpdateServiceRequest): Promise<{ success: boolean }> {
    const service = this.servicesStore.get(serviceId);
    if (!service) return { success: false };
    
    if (req.name !== undefined) service.name = req.name;
    if (req.description !== undefined) service.description = req.description;
    if (req.price !== undefined) service.price = req.price;
    if (req.duration !== undefined) service.duration = req.duration;
    
    return { success: true };
  }

  async updateTariffs(req: UpdateTariffsRequest): Promise<{ success: boolean }> {
    if (!req.tariffs || req.tariffs.length === 0) {
      throw new Error('Liste des tarifs obligatoire');
    }
    
    for (const tariff of req.tariffs) {
      const { id, name, price, category } = tariff;
      
      if (id) {
        const cat = this.vehicleCategoriesStore.get(id);
        if (cat) {
          cat.basePrice = price;
        }
      } else {
        const newId = CatalogService.generateId('vc');
        const cat: VehicleCategory = {
          id: newId,
          tenantId: 'tenant_1',
          name: name,
          basePrice: price,
          createdAt: new Date().toISOString(),
        };
        this.vehicleCategoriesStore.set(newId, cat);
      }
    }
    
    return { success: true };
  }
}
