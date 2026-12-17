export interface CreateWasherRequest {
  fullName: string;
  phone: string;
  specialty?: string;
  teamRole?: string;
  rotationGroup?: string;
}

export interface UpdateWasherStatusRequest {
  status: "DISPONIBLE" | "EN_POSTE" | "REPOS";
}

export interface UpdateWasherRoleRequest {
  teamRole?: string;
  rotationGroup?: string;
}

export interface WasherResponse {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: "DISPONIBLE" | "EN_POSTE" | "REPOS";
  teamRole: string;
  rotationGroup: string;
}

export class WashersService {
  private static generateWasherId(): string {
    return "was_" + Math.random().toString(16).slice(2, 14).padStart(12, "0");
  }

  static async createWasher(
    req: CreateWasherRequest,
  ): Promise<{ success: boolean }> {
    if (
      !req.fullName ||
      req.fullName.trim() === "" ||
      !req.phone ||
      req.phone.trim() === ""
    ) {
      throw new Error("Nom et téléphone requis");
    }

    return { success: true };
  }

  static async updateWasherStatus(
    washerId: string,
    req: UpdateWasherStatusRequest,
  ): Promise<{ success: boolean }> {
    const validStatuses = ["DISPONIBLE", "EN_POSTE", "REPOS"];
    if (!validStatuses.includes(req.status)) {
      throw new Error("Statut de laveur invalide");
    }

    return { success: true };
  }

  static async updateWasherRole(
    washerId: string,
    req: UpdateWasherRoleRequest,
  ): Promise<{ success: boolean }> {
    const validRoles = ["", "LAVEUR", "CHEF_EQUIPE"];
    const validGroups = ["", "EQUIPE_A", "EQUIPE_B", "POLYVALENT"];

    if (req.teamRole && !validRoles.includes(req.teamRole)) {
      throw new Error("Rôle invalide");
    }
    if (req.rotationGroup && !validGroups.includes(req.rotationGroup)) {
      throw new Error("Groupe de rotation invalide");
    }

    return { success: true };
  }

  static async listWashers(): Promise<{ washers: WasherResponse[] }> {
    const washers: WasherResponse[] = [
      {
        id: WashersService.generateWasherId(),
        fullName: "Jean Dupont",
        phone: "+2250700000001",
        specialty: "Lavage express",
        status: "DISPONIBLE",
        teamRole: "LAVEUR",
        rotationGroup: "EQUIPE_A",
      },
      {
        id: WashersService.generateWasherId(),
        fullName: "Paul Martin",
        phone: "+2250700000002",
        specialty: "Finition détail",
        status: "EN_POSTE",
        teamRole: "CHEF_EQUIPE",
        rotationGroup: "EQUIPE_A",
      },
      {
        id: WashersService.generateWasherId(),
        fullName: "Pierre Kouassi",
        phone: "+2250700000003",
        specialty: "Polissage",
        status: "REPOS",
        teamRole: "LAVEUR",
        rotationGroup: "EQUIPE_B",
      },
    ];

    return { washers };
  }
}
