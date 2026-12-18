import type { Database } from '../../config/database.js';
import { sql } from 'drizzle-orm';

export interface CreateWasherRequest {
  fullName: string;
  phone: string;
  specialty?: string;
  teamRole?: 'LAVEUR' | 'CHEF_EQUIPE' | 'TECHNICIEN';
  rotationGroup?: 'EQUIPE_A' | 'EQUIPE_B' | 'POLYVALENT';
}

export interface UpdateWasherStatusRequest {
  status: 'DISPONIBLE' | 'EN_POSTE' | 'REPOS';
}

export interface UpdateWasherRoleRequest {
  teamRole?: 'LAVEUR' | 'CHEF_EQUIPE' | 'TECHNICIEN';
  rotationGroup?: 'EQUIPE_A' | 'EQUIPE_B' | 'POLYVALENT';
}

export interface WasherResponse {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: 'DISPONIBLE' | 'EN_POSTE' | 'REPOS';
  teamRole: string;
  rotationGroup: string;
}

export interface ShiftSchedule {
  washerId: string;
  date: string; // ISO date string
  shiftType: 'MATIN' | 'SOIR' | 'NUIT' | 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU';
  isActive: boolean;
}

export class WashersService {
  private readonly db: Database;

  constructor(dbParam: Database) {
    this.db = dbParam;
  }

  // In-memory store for washers (would be database in production)
  private readonly washerStore: Map<string, WasherResponse> = new Map();
  private readonly shiftStore: Map<string, ShiftSchedule> = new Map();

  // Generate IDs
  private generateWasherId(): string {
    return `was_${Math.random().toString(16).slice(2, 14).padStart(12, '0')}`;
  }
  private generateShiftId(): string {
    return `shf_${Math.random().toString(16).slice(2, 14).padStart(12, '0')}`;
  }

  // --- Existing washer management ---

  async createWasher(req: CreateWasherRequest): Promise<{ success: boolean; washerId: string }> {
    if (
      !req.fullName ||
      req.fullName.trim() === '' ||
      !req.phone ||
      req.phone.trim() === ''
    ) {
      throw new Error('Nom et téléphone requis');
    }

    const washerId = this.generateWasherId();
    const washer: WasherResponse = {
      id: washerId,
      fullName: req.fullName.trim(),
      phone: req.phone.trim(),
      specialty: req.specialty || '',
      status: 'DISPONIBLE',
      teamRole: req.teamRole || 'LAVEUR',
      rotationGroup: req.rotationGroup || 'EQUIPE_A',
    };

    this.washerStore.set(washerId, washer);
    return { success: true, washerId };
  }

  async updateWasherStatus(washerId: string, req: UpdateWasherStatusRequest): Promise<{ success: boolean }> {
    const washer = this.washerStore.get(washerId);
    if (!washer) return { success: false };

    const validStatuses = ['DISPONIBLE', 'EN_POSTE', 'REPOS'];
    if (!validStatuses.includes(req.status)) {
      throw new Error('Statut de laveur invalide');
    }

    washer.status = req.status;
    this.washerStore.set(washerId, washer);
    return { success: true };
  }

  async updateWasherRole(washerId: string, req: UpdateWasherRoleRequest): Promise<{ success: boolean }> {
    const washer = this.washerStore.get(washerId);
    if (!washer) return { success: false };

    const validRoles = ['LAVEUR', 'CHEF_EQUIPE', 'TECHNICIEN'];
    const validGroups = ['EQUIPE_A', 'EQUIPE_B', 'POLYVALENT'];

    if (req.teamRole && !validRoles.includes(req.teamRole)) {
      throw new Error('Rôle invalide');
    }
    if (req.rotationGroup && !validGroups.includes(req.rotationGroup)) {
      throw new Error('Groupe de rotation invalide');
    }

    if (req.teamRole) washer.teamRole = req.teamRole;
    if (req.rotationGroup) washer.rotationGroup = req.rotationGroup;

    this.washerStore.set(washerId, washer);
    return { success: true };
  }

  async listWashers(): Promise<{ washers: WasherResponse[] }> {
    return { washers: Array.from(this.washerStore.values()) };
  }

  // --- Planning features ---

  async createShiftSchedule(req: Omit<ShiftSchedule, 'isActive'>): Promise<{ shiftId: string; shift: ShiftSchedule }> {
    const shiftId = this.generateShiftId();
    const shift: ShiftSchedule = {
      washerId: req.washerId,
      date: req.date,
      shiftType: req.shiftType,
      isActive: true,
    };

    this.shiftStore.set(shiftId, shift);
    return { shiftId, shift };
  }

  async updateShiftSchedule(shiftId: string, req: Partial<Pick<ShiftSchedule, 'shiftType' | 'date'>>): Promise<{ success: boolean }> {
    const shift = this.shiftStore.get(shiftId);
    if (!shift) return { success: false };

    if (req.shiftType !== undefined) shift.shiftType = req.shiftType;
    if (req.date !== undefined) shift.date = req.date;

    this.shiftStore.set(shiftId, shift);
    return { success: true };
  }

  async deleteShiftSchedule(shiftId: string): Promise<{ success: boolean }> {
    this.shiftStore.delete(shiftId);
    return { success: true };
  }

  async getShiftSchedule(shiftId: string): Promise<{ shift: ShiftSchedule | null }> {
    const shift = this.shiftStore.get(shiftId);
    if (!shift) return { shift: null };
    return { shift };
  }

  async listShiftSchedules(washerId?: string): Promise<{ shifts: ShiftSchedule[] }> {
    const shifts = Array.from(this.shiftStore.values());
    if (washerId) {
      return { shifts: shifts.filter((s) => s.washerId === washerId) };
    }
    return { shifts };
  }

  async listWashersWithPlanning(): Promise<{
    washers: WasherResponse[];
    shifts: ShiftSchedule[];
  }> {
    const washers = Array.from(this.washerStore.values());
    const shifts = Array.from(this.shiftStore.values());
    return { washers, shifts };
  }
}
