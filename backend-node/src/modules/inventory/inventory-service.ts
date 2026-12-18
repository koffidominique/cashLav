import type { Database } from '../../config/database.js';

export interface InventoryCreateRequest {
  name: string;
  unit?: string;
  quantity?: number;
  minThreshold?: number;
  unitCostFCFA?: number;
}

export interface InventoryRestockRequest {
  quantity: number;
  unitCostFCFA?: number;
  note?: string;
}

export interface InventoryConsumeRequest {
  quantity: number;
  note?: string;
}

export interface InventoryThresholdRequest {
  minThreshold: number;
}

export interface InventoryItemResponse {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  unitCostFCFA: number;
  totalValueFCFA: number;
  status: 'OK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
}

export class InventoryService {
  private readonly storage: Map<string, InventoryItemResponse> = new Map();

  private generateId(): string {
    return `inv_${Math.random().toString(16).slice(2, 14).padStart(12, '0')}`;
  }

  async create(req: InventoryCreateRequest): Promise<{ item: InventoryItemResponse }> {
    if (!req.name || req.name.trim() === '') {
      throw new Error('Nom d\'article requis');
    }

    const quantity = req.quantity ?? 0;
    const minThreshold = req.minThreshold ?? 5;
    const unitCostFCFA = req.unitCostFCFA ?? 0;

    if (quantity < 0 || minThreshold < 0 || unitCostFCFA < 0) {
      throw new Error('Valeurs négatives interdites');
    }

    const item: InventoryItemResponse = {
      id: this.generateId(),
      name: req.name.trim(),
      unit: req.unit || 'unité',
      quantity,
      minThreshold,
      unitCostFCFA,
      totalValueFCFA: quantity * unitCostFCFA,
      status:
        quantity === 0
          ? 'OUT_OF_STOCK'
          : quantity <= minThreshold
            ? 'LOW_STOCK'
            : 'OK',
    };

    this.storage.set(item.id, item);
    return { item };
  }

  async restock(itemId: string, req: InventoryRestockRequest): Promise<{ item: InventoryItemResponse }> {
    if (req.quantity <= 0) {
      throw new Error('Quantité de réapprovisionnement doit être positive');
    }

    const item = this.storage.get(itemId);
    if (!item) throw new Error('Article non trouvé');

    const newQuantity = item.quantity + req.quantity;
    const newTotalValue = newQuantity * (req.unitCostFCFA ?? item.unitCostFCFA ?? 0);

    const updatedItem: InventoryItemResponse = {
      ...item,
      quantity: newQuantity,
      totalValueFCFA: newTotalValue,
      minThreshold: item.minThreshold,
      status:
        newQuantity === 0
          ? 'OUT_OF_STOCK'
          : newQuantity <= item.minThreshold
            ? 'LOW_STOCK'
            : 'OK',
    };

    this.storage.set(itemId, updatedItem);
    return { item: updatedItem };
  }

  async consume(itemId: string, req: InventoryConsumeRequest): Promise<{ item: InventoryItemResponse }> {
    if (req.quantity <= 0) {
      throw new Error('Quantité de consommation doit être positive');
    }

    const item = this.storage.get(itemId);
    if (!item) throw new Error('Article non trouvé');

    const newQuantity = Math.max(0, item.quantity - req.quantity);
    const newTotalValue = newQuantity * (item.unitCostFCFA ?? 0);

    const updatedItem: InventoryItemResponse = {
      ...item,
      quantity: newQuantity,
      totalValueFCFA: newQuantity * (item.unitCostFCFA ?? 0),
      minThreshold: item.minThreshold,
      status:
        newQuantity === 0
          ? 'OUT_OF_STOCK'
          : newQuantity <= item.minThreshold
            ? 'LOW_STOCK'
            : 'OK',
    };

    this.storage.set(itemId, updatedItem);
    return { item: updatedItem };
  }

  async setThreshold(itemId: string, req: InventoryThresholdRequest): Promise<{ item: InventoryItemResponse }> {
    if (req.minThreshold < 0) {
      throw new Error('Seuil minimum ne peut pas être négatif');
    }

    const item = this.storage.get(itemId);
    if (!item) throw new Error('Article non trouvé');

    const updatedItem: InventoryItemResponse = {
      ...item,
      minThreshold: req.minThreshold,
      status:
        item.quantity <= req.minThreshold ? 'LOW_STOCK' : 'OK',
    };

    this.storage.set(itemId, updatedItem);
    return { item: updatedItem };
  }

  async delete(itemId: string): Promise<{ success: boolean }> {
    this.storage.delete(itemId);
    return { success: true };
  }

  async list(): Promise<{ items: InventoryItemResponse[] }> {
    return { items: Array.from(this.storage.values()) };
  }
}
