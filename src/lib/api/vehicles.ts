import { request } from "./core.ts";
import type { SessionContext, BusinessVehicleCategory, Service, Customer, Vehicle, VehicleCategory } from "../../types/erp.ts";

export async function listVehicleCategories(
  ctx: SessionContext,
): Promise<BusinessVehicleCategory[]> {
  return request<BusinessVehicleCategory[]>(
    "/api/v1/app/vehicle-categories",
    ctx,
  );
}

export async function createVehicleCategory(
  ctx: SessionContext,
  payload: {
    name: string;
    slug: string;
    description?: string;
    displayOrder?: number;
  },
): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>(
    "/api/v1/app/vehicle-categories",
    ctx,
    {
      method: "POST",
      body: payload,
      requireOnline: true,
    },
  );
}

export async function updateVehicleCategory(
  ctx: SessionContext,
  id: string,
  payload: {
    name?: string;
    description?: string;
    displayOrder?: number;
    isActive?: boolean;
  },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/vehicle-categories/${id}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}

export async function listServices(ctx: SessionContext): Promise<Service[]> {
  return request<Service[]>("/api/v1/app/services", ctx);
}

export async function createService(
  ctx: SessionContext,
  payload: {
    categoryId?: string;
    name: string;
    description?: string;
    durationMinutes?: number;
    commissionRate?: number;
    shampooMl?: number;
    waxMl?: number;
    rimCleanerMl?: number;
    displayOrder?: number;
  },
): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>("/api/v1/app/services", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}

export async function updateService(
  ctx: SessionContext,
  id: string,
  payload: {
    name?: string;
    description?: string;
    durationMinutes?: number;
    commissionRate?: number;
    shampooMl?: number;
    waxMl?: number;
    rimCleanerMl?: number;
    displayOrder?: number;
    isActive?: boolean;
  },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/services/${id}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}

export async function listCustomers(ctx: SessionContext): Promise<Customer[]> {
  return request<Customer[]>("/api/v1/app/customers", ctx);
}

export async function createCustomer(
  ctx: SessionContext,
  payload: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
    vehiclePlate?: string;
    vehicleModel?: string;
    category?: string;
  },
): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>("/api/v1/app/customers", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}

export async function updateCustomer(
  ctx: SessionContext,
  id: string,
  payload: {
    name?: string;
    phone?: string;
    email?: string;
    address?: string;
    vehiclePlate?: string;
    vehicleModel?: string;
    category?: string;
  },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/customers/${id}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}

export async function listVehicles(ctx: SessionContext): Promise<Vehicle[]> {
  return request<Vehicle[]>("/api/v1/app/vehicles", ctx);
}

export async function createVehicle(
  ctx: SessionContext,
  payload: {
    customerId?: string;
    licensePlate: string;
    model: string;
    categoryId?: string;
  },
): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>("/api/v1/app/vehicles", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}

export async function updateVehicle(
  ctx: SessionContext,
  id: string,
  payload: {
    licensePlate?: string;
    model?: string;
    categoryId?: string;
    isActive?: boolean;
  },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/vehicles/${id}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}