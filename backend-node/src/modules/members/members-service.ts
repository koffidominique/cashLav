export interface Member {
  id: string;
  userId: string;
  role: "OWNER" | "MANAGER" | "CASHIER" | "TECHNICIAN" | "VIEWER";
  status: "ACTIVE" | "INVITED" | "DISABLED";
  createdAt: string;
  fullName?: string;
  email?: string;
}

export interface Permission {
  slug: string;
  name: string;
  description: string;
  category: string;
}

export interface Role {
  id: string;
  slug: string;
  name: string;
  description: string;
  permissions: string[];
}

export interface CreateMemberRequest {
  email: string;
  role: "OWNER" | "MANAGER" | "CASHIER" | "TECHNICIAN" | "VIEWER";
}

export interface UpdateMemberRequest {
  role?: "OWNER" | "MANAGER" | "CASHIER" | "TECHNICIAN" | "VIEWER";
  status?: "ACTIVE" | "INVITED" | "DISABLED";
}

export interface UpdateMemberPermissionsRequest {
  permissions: Record<string, boolean>;
}

export interface CreateRoleRequest {
  name: string;
  description?: string;
  permissions: string[];
}

export class MembersService {
  static async listMembers(): Promise<{ members: Member[] }> {
    const today = new Date().toISOString().split("T")[0] as string;

    const members: Member[] = [
      {
        id: "mem_1",
        userId: "usr_1",
        role: "OWNER",
        status: "ACTIVE",
        createdAt: today,
        fullName: "Admin System",
        email: "admin@servlavauto.com",
      },
      {
        id: "mem_2",
        userId: "usr_2",
        role: "MANAGER",
        status: "ACTIVE",
        createdAt: today,
        fullName: "Manager Station",
        email: "manager@servlavauto.com",
      },
    ];
    return { members };
  }

  static async createMember(
    req: CreateMemberRequest,
  ): Promise<{ success: boolean; memberId: string }> {
    if (!req.email || !req.role) {
      throw new Error("Email et rôle obligatoires");
    }
    if (
      !["OWNER", "MANAGER", "CASHIER", "TECHNICIAN", "VIEWER"].includes(
        req.role,
      )
    ) {
      throw new Error("Rôle invalide");
    }
    return { success: true, memberId: "mem_new_" + Date.now() };
  }

  static async updateMember(
    memberId: string,
    req: UpdateMemberRequest,
  ): Promise<{ success: boolean }> {
    if (!memberId) {
      throw new Error("ID membre obligatoire");
    }
    if (
      req.role &&
      !["OWNER", "MANAGER", "CASHIER", "TECHNICIAN", "VIEWER"].includes(
        req.role,
      )
    ) {
      throw new Error("Rôle invalide");
    }
    if (req.status && !["ACTIVE", "INVITED", "DISABLED"].includes(req.status)) {
      throw new Error("Statut invalide");
    }
    return { success: true };
  }

  static async getMemberPermissions(
    memberId: string,
  ): Promise<{ permissions: Record<string, boolean> }> {
    if (!memberId) {
      throw new Error("ID membre obligatoire");
    }
    const permissions: Record<string, boolean> = {
      "cash.manage": true,
      "orders.manage": true,
      "washers.manage": true,
      "inventory.manage": true,
      "planning.manage": true,
      "members.manage": false,
    };
    return { permissions };
  }

  static async updateMemberPermissions(
    memberId: string,
    req: UpdateMemberPermissionsRequest,
  ): Promise<{ success: boolean }> {
    if (!memberId) {
      throw new Error("ID membre obligatoire");
    }
    if (!req.permissions) {
      throw new Error("Permissions obligatoires");
    }
    return { success: true };
  }

  static async listPermissions(): Promise<{ permissions: Permission[] }> {
    const permissions: Permission[] = [
      {
        slug: "cash.manage",
        name: "Gestion caisse",
        description: "Ouvrir, fermer, encaisser",
        category: "Caisse",
      },
      {
        slug: "orders.manage",
        name: "Gestion commandes",
        description: "Créer, modifier, annuler commandes",
        category: "Commandes",
      },
      {
        slug: "washers.manage",
        name: "Gestion laveurs",
        description: "Créer, modifier, supprimer laveurs",
        category: "Laveurs",
      },
      {
        slug: "inventory.manage",
        name: "Gestion stock",
        description: "Gérer les stocks et inventaires",
        category: "Stock",
      },
      {
        slug: "planning.manage",
        name: "Gestion planning",
        description: "Gérer plannings et congés",
        category: "Planning",
      },
      {
        slug: "members.manage",
        name: "Gestion membres",
        description: "Ajouter, modifier, supprimer membres",
        category: "Membres",
      },
    ];
    return { permissions };
  }

  static async listRoles(): Promise<{ roles: Role[] }> {
    const roles: Role[] = [
      {
        id: "role_1",
        slug: "OWNER",
        name: "Propriétaire",
        description: "Accès complet",
        permissions: ["*"],
      },
      {
        id: "role_2",
        slug: "MANAGER",
        name: "Manager",
        description: "Gestion station",
        permissions: [
          "cash.manage",
          "orders.manage",
          "washers.manage",
          "inventory.manage",
          "planning.manage",
        ],
      },
      {
        id: "role_3",
        slug: "CASHIER",
        name: "Caissier",
        description: "Gestion caisse",
        permissions: ["cash.manage", "orders.manage"],
      },
    ];
    return { roles };
  }

  static async createRole(
    req: CreateRoleRequest,
  ): Promise<{ success: boolean; roleId: string }> {
    if (!req.name || !req.permissions) {
      throw new Error("Nom et permissions obligatoires");
    }
    return { success: true, roleId: "role_new_" + Date.now() };
  }
}
