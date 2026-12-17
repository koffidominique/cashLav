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
  status: "OK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

export class InventoryService {
  private static generateItemId(): string {
    return "inv_" + Math.random().toString(16).slice(2, 14).padStart(12, "0");
  }

  static async create(
    req: InventoryCreateRequest,
  ): Promise<{ item: InventoryItemResponse }> {
    if (!req.name || req.name.trim() === "") {
      throw new Error("Nom d'article requis");
    }

    const quantity = req.quantity ?? 0;
    const minThreshold = req.minThreshold ?? 5;
    const unitCostFCFA = req.unitCostFCFA ?? 0;

    if (quantity < 0 || minThreshold < 0 || unitCostFCFA < 0) {
      throw new Error("Valeurs négatives interdites");
    }

    const item: InventoryItemResponse = {
      id: InventoryService.generateItemId(),
      name: req.name.trim(),
      unit: req.unit || "unité",
      quantity,
      minThreshold,
      unitCostFCFA,
      totalValueFCFA: quantity * unitCostFCFA,
      status:
        quantity === 0
          ? "OUT_OF_STOCK"
          : quantity <= minThreshold
            ? "LOW_STOCK"
            : "OK",
    };

    return { item };
  }

  static async restock(
    itemId: string,
    req: InventoryRestockRequest,
  ): Promise<{ item: InventoryItemResponse }> {
    if (req.quantity <= 0) {
      throw new Error("Quantité de réapprovisionnement doit être positive");
    }

    const newQuantity = 100 + req.quantity;
    const item: InventoryItemResponse = {
      id: itemId,
      name: "Article exemple",
      unit: "unité",
      quantity: newQuantity,
      minThreshold: 5,
      unitCostFCFA: req.unitCostFCFA ?? 500,
      totalValueFCFA: newQuantity * (req.unitCostFCFA ?? 500),
      status: newQuantity <= 5 ? "LOW_STOCK" : "OK",
    };

    return { item };
  }

  static async consume(
    itemId: string,
    req: InventoryConsumeRequest,
  ): Promise<{ item: InventoryItemResponse }> {
    if (req.quantity <= 0) {
      throw new Error("Quantité de consommation doit être positive");
    }

    const newQuantity = Math.max(0, 100 - req.quantity);
    const item: InventoryItemResponse = {
      id: itemId,
      name: "Article exemple",
      unit: "unité",
      quantity: newQuantity,
      minThreshold: 5,
      unitCostFCFA: 500,
      totalValueFCFA: newQuantity * 500,
      status:
        newQuantity === 0
          ? "OUT_OF_STOCK"
          : newQuantity <= 5
            ? "LOW_STOCK"
            : "OK",
    };

    return { item };
  }

  static async setThreshold(
    itemId: string,
    req: InventoryThresholdRequest,
  ): Promise<{ item: InventoryItemResponse }> {
    if (req.minThreshold < 0) {
      throw new Error("Seuil minimum ne peut pas être négatif");
    }

    const item: InventoryItemResponse = {
      id: itemId,
      name: "Article exemple",
      unit: "unité",
      quantity: 100,
      minThreshold: req.minThreshold,
      unitCostFCFA: 500,
      totalValueFCFA: 100 * 500,
      status: 100 <= req.minThreshold ? "LOW_STOCK" : "OK",
    };

    return { item };
  }

  static async delete(itemId: string): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async list(): Promise<{ items: InventoryItemResponse[] }> {
    const items: InventoryItemResponse[] = [
      {
        id: InventoryService.generateItemId(),
        name: "Savon lavage",
        unit: "L",
        quantity: 45,
        minThreshold: 10,
        unitCostFCFA: 2500,
        totalValueFCFA: 45 * 2500,
        status: "OK",
      },
      {
        id: InventoryService.generateItemId(),
        name: "Chiffon microfibre",
        unit: "pièce",
        quantity: 8,
        minThreshold: 10,
        unitCostFCFA: 500,
        totalValueFCFA: 8 * 500,
        status: "LOW_STOCK",
      },
      {
        id: InventoryService.generateItemId(),
        name: "Cire protection",
        unit: "pot",
        quantity: 0,
        minThreshold: 5,
        unitCostFCFA: 5000,
        totalValueFCFA: 0,
        status: "OUT_OF_STOCK",
      },
    ];

    return { items };
  }
}
