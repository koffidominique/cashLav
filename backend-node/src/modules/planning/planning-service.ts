export interface Shift {
  id: string;
  washerId: string;
  washerName: string;
  date: string;
  group: "EQUIPE_A" | "EQUIPE_B" | "POLYVALENT";
  status: "PLANIFIE" | "EN_COURS" | "TERMINE" | "ABSENT";
}

export interface LeaveRequest {
  id: string;
  washerId: string;
  washerName: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "EN_ATTENTE" | "APPROUVE" | "REFUSE";
}

export interface UpdateShiftsRequest {
  shifts: Shift[];
}

export interface CreateLeaveRequest {
  washerId: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface ReviewLeaveRequest {
  status: "APPROUVE" | "REFUSE";
  comment?: string;
}

export class PlanningService {
  static async listShifts(): Promise<{ shifts: Shift[] }> {
    const today = new Date().toISOString().split("T")[0] as string;

    const shifts: Shift[] = [
      {
        id: "shift_1",
        washerId: "was_1",
        washerName: "Jean Dupont",
        date: today,
        group: "EQUIPE_A",
        status: "PLANIFIE",
      },
      {
        id: "shift_2",
        washerId: "was_2",
        washerName: "Paul Martin",
        date: today,
        group: "EQUIPE_A",
        status: "EN_COURS",
      },
    ];
    return { shifts };
  }

  static async updateShifts(
    req: UpdateShiftsRequest,
  ): Promise<{ success: boolean }> {
    if (!req.shifts || req.shifts.length === 0) {
      throw new Error("Aucun planning fourni");
    }
    return { success: true };
  }

  static async rotateShifts(): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async createLeave(
    req: CreateLeaveRequest,
  ): Promise<{ success: boolean }> {
    if (!req.washerId || !req.startDate || !req.endDate || !req.reason) {
      throw new Error("Tous les champs sont obligatoires");
    }
    return { success: true };
  }

  static async listLeaves(): Promise<{ leaves: LeaveRequest[] }> {
    const today = new Date().toISOString().split("T")[0] as string;
    const tomorrow = new Date(Date.now() + 86400000)
      .toISOString()
      .split("T")[0] as string;

    const leaves: LeaveRequest[] = [
      {
        id: "leave_1",
        washerId: "was_3",
        washerName: "Pierre Kouassi",
        startDate: today,
        endDate: tomorrow,
        reason: "Congé annuel",
        status: "EN_ATTENTE",
      },
    ];
    return { leaves };
  }

  static async reviewLeave(
    leaveId: string,
    req: ReviewLeaveRequest,
  ): Promise<{ success: boolean }> {
    if (!leaveId) {
      throw new Error("ID de demande de congé obligatoire");
    }
    if (!req.status || !["APPROUVE", "REFUSE"].includes(req.status)) {
      throw new Error("Statut invalide");
    }
    return { success: true };
  }
}
