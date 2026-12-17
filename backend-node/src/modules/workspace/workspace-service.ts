interface WorkspacePackage {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  commissionRate: number;
  pricesFCFA: {
    BERLINE: number;
    SUV: number;
    PICKUP: number;
    MOTO: number;
    MINICAR: number;
  };
  shampooMl: number;
  waxMl: number;
  rimCleanerMl: number;
}

interface WorkspaceOption {
  id: string;
  name: string;
  priceFCFA: number;
}

interface WorkspaceStation {
  id: string;
  name: string;
  isDefault: boolean;
}

interface WorkspaceBay {
  id: string;
  stationId: string;
  name: string;
  status: "LIBRE" | "OCCUPE" | "EN_PAUSE" | "HORS_SERVICE";
  currentTicketId?: string;
}

interface WorkspaceWasher {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: "DISPONIBLE" | "EN_POSTE" | "REPOS";
  teamRole: string;
  rotationGroup: string;
}

interface WorkspaceTicket {
  id: string;
  category: "BERLINE" | "SUV" | "PICKUP" | "MOTO" | "MINICAR";
  clientName: string;
  clientPhone: string;
  packageId: string;
  packageName: string;
  extraOptions: string[];
  bayId: string;
  washerId: string;
  status: "EN_ATTENTE" | "EN_COURS" | "TERMINE" | "ANNULE";
  basePriceFCFA: number;
  optionsPriceFCFA: number;
  discountFCFA: number;
  totalFCFA: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

interface WorkspaceCashSession {
  id: string;
  openedAt: string;
  closedAt?: string;
  openedBy: string;
  initialCashFCFA: number;
  finalCashFCFA?: number;
}

interface WorkspaceResponse {
  packages: WorkspacePackage[];
  options: WorkspaceOption[];
  stations: WorkspaceStation[];
  bays: WorkspaceBay[];
  washers: WorkspaceWasher[];
  tickets: WorkspaceTicket[];
  cashSessions: WorkspaceCashSession[];
}

export class WorkspaceService {
  private static generateId(prefix: string): string {
    return (
      prefix + "_" + Math.random().toString(16).slice(2, 14).padStart(12, "0")
    );
  }

  static async getWorkspace(): Promise<{ workspace: WorkspaceResponse }> {
    const workspace: WorkspaceResponse = {
      packages: [
        {
          id: "pkg_basic",
          name: "Basique",
          description: "Lavage extérieur simple",
          durationMinutes: 30,
          commissionRate: 0.3,
          pricesFCFA: {
            BERLINE: 5000,
            SUV: 7000,
            PICKUP: 8000,
            MOTO: 2000,
            MINICAR: 4000,
          },
          shampooMl: 100,
          waxMl: 0,
          rimCleanerMl: 0,
        },
        {
          id: "pkg_standard",
          name: "Standard",
          description: "Lavage complet extérieur + intérieur",
          durationMinutes: 60,
          commissionRate: 0.35,
          pricesFCFA: {
            BERLINE: 10000,
            SUV: 14000,
            PICKUP: 16000,
            MOTO: 4000,
            MINICAR: 8000,
          },
          shampooMl: 150,
          waxMl: 50,
          rimCleanerMl: 30,
        },
        {
          id: "pkg_premium",
          name: "Premium",
          description: "Lavage détaillé complet avec protection",
          durationMinutes: 120,
          commissionRate: 0.4,
          pricesFCFA: {
            BERLINE: 20000,
            SUV: 28000,
            PICKUP: 32000,
            MOTO: 8000,
            MINICAR: 16000,
          },
          shampooMl: 200,
          waxMl: 100,
          rimCleanerMl: 60,
        },
      ],
      options: [],
      stations: [
        {
          id: WorkspaceService.generateId("st"),
          name: "Station Principale",
          isDefault: true,
        },
      ],
      bays: [
        {
          id: WorkspaceService.generateId("bay"),
          stationId: "st_default",
          name: "Baie 1",
          status: "LIBRE",
        },
        {
          id: WorkspaceService.generateId("bay"),
          stationId: "st_default",
          name: "Baie 2",
          status: "LIBRE",
        },
        {
          id: WorkspaceService.generateId("bay"),
          stationId: "st_default",
          name: "Baie 3",
          status: "OCCUPE",
        },
      ],
      washers: [
        {
          id: WorkspaceService.generateId("was"),
          fullName: "Jean Dupont",
          phone: "+2250700000001",
          specialty: "Lavage express",
          status: "DISPONIBLE",
          teamRole: "LAVEUR",
          rotationGroup: "EQUIPE_A",
        },
        {
          id: WorkspaceService.generateId("was"),
          fullName: "Paul Martin",
          phone: "+2250700000002",
          specialty: "Finition détail",
          status: "EN_POSTE",
          teamRole: "CHEF_EQUIPE",
          rotationGroup: "EQUIPE_A",
        },
        {
          id: WorkspaceService.generateId("was"),
          fullName: "Pierre Kouassi",
          phone: "+2250700000003",
          specialty: "Polissage",
          status: "REPOS",
          teamRole: "LAVEUR",
          rotationGroup: "EQUIPE_B",
        },
      ],
      tickets: [],
      cashSessions: [],
    };

    return { workspace };
  }
}
