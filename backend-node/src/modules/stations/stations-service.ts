export interface CreateStationRequest {
  name: string;
  commune: string;
  code?: string;
}

export interface UpdateBayStatusRequest {
  status: "LIBRE" | "OCCUPEE" | "MAINTENANCE";
}

export interface CreateBayRequest {
  name: string;
  bayType: string;
}

export interface UpdateBayRequest {
  name?: string;
  bayType?: string;
}

export interface StationResponse {
  id: string;
  name: string;
  code: string;
  commune: string;
  isActive: boolean;
}

export interface BayResponse {
  id: string;
  stationId: string;
  name: string;
  bayType: string;
  status: "LIBRE" | "OCCUPEE" | "MAINTENANCE";
  currentTicketId?: string;
}

export class StationsService {
  private static generateStationId(): string {
    return "sta_" + Math.random().toString(16).slice(2, 14).padStart(12, "0");
  }

  private static generateBayId(): string {
    return "bay_" + Math.random().toString(16).slice(2, 14).padStart(12, "0");
  }

  private static stationCodeFromName(name: string): string {
    return (
      name
        .replace(/[^a-zA-Z]/g, "")
        .toUpperCase()
        .slice(0, 8) + "S"
    );
  }

  static async createStation(
    req: CreateStationRequest,
  ): Promise<{ success: boolean }> {
    const name = req.name.trim();
    const commune = req.commune.trim();

    if (
      name.length < 2 ||
      name.length > 120 ||
      commune.length < 2 ||
      commune.length > 100
    ) {
      throw new Error("Nom, commune ou code de station invalide");
    }

    const code =
      req.code?.trim().toUpperCase() ||
      StationsService.stationCodeFromName(name);

    if (code.length > 16) {
      throw new Error("Code de station trop long (max 16 caractères)");
    }

    return { success: true };
  }

  static async updateBayStatus(
    bayId: string,
    req: UpdateBayStatusRequest,
  ): Promise<{ success: boolean }> {
    const validStatuses = ["LIBRE", "OCCUPEE", "MAINTENANCE"];
    if (!validStatuses.includes(req.status)) {
      throw new Error("Statut de baie invalide");
    }

    return { success: true };
  }

  static async createBay(req: CreateBayRequest): Promise<{ success: boolean }> {
    if (
      !req.name ||
      req.name.trim() === "" ||
      !req.bayType ||
      req.bayType.trim() === ""
    ) {
      throw new Error("Nom et type de baie requis");
    }

    return { success: true };
  }

  static async updateBay(
    bayId: string,
    req: UpdateBayRequest,
  ): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async listStations(): Promise<{ stations: StationResponse[] }> {
    const stations: StationResponse[] = [
      {
        id: StationsService.generateStationId(),
        name: "Station Marcory",
        code: "MARCORYS",
        commune: "Marcory",
        isActive: true,
      },
      {
        id: StationsService.generateStationId(),
        name: "Station Plateau",
        code: "PLATEAUS",
        commune: "Plateau",
        isActive: true,
      },
    ];

    return { stations };
  }

  static async listBays(): Promise<{ bays: BayResponse[] }> {
    const bays: BayResponse[] = [
      {
        id: StationsService.generateBayId(),
        stationId: "sta_001",
        name: "Piste 1",
        bayType: "LAVAGE",
        status: "LIBRE",
      },
      {
        id: StationsService.generateBayId(),
        stationId: "sta_001",
        name: "Piste 2",
        bayType: "LAVAGE",
        status: "OCCUPEE",
      },
      {
        id: StationsService.generateBayId(),
        stationId: "sta_001",
        name: "Zone Séchage",
        bayType: "SECHAGE",
        status: "LIBRE",
      },
    ];

    return { bays };
  }
}
