export interface AdminStats {
  totalTenants: number;
  totalRevenue: number;
  totalOrders: number;
  activeSubscriptions: number;
  recentSignups: Array<{
    tenantId: string;
    email: string;
    createdAt: string;
  }>;
  revenueByPeriod: Array<{
    period: string;
    amount: number;
  }>;
}

export interface SystemHealth {
  status: "healthy" | "degraded" | "down";
  database: boolean;
  smsGateway: boolean;
  paymentGateway: boolean;
  uptime: number;
}

export interface TenantInfo {
  id: string;
  name: string;
  email: string;
  plan: string;
  status: "active" | "suspended";
  createdAt: string;
}

export interface UpdateTenantStatusRequest {
  status: "active" | "suspended";
}

export class AdminService {
  static async getStats(): Promise<{ stats: AdminStats }> {
    const today = new Date().toISOString();
    const stats: AdminStats = {
      totalTenants: 125,
      totalRevenue: 25000000,
      totalOrders: 8500,
      activeSubscriptions: 110,
      recentSignups: [
        { tenantId: "tenant_1", email: "client1@test.com", createdAt: today },
        { tenantId: "tenant_2", email: "client2@test.com", createdAt: today },
      ],
      revenueByPeriod: [
        { period: "2026-01", amount: 4500000 },
        { period: "2026-02", amount: 5200000 },
        { period: "2026-03", amount: 5800000 },
      ],
    };
    return { stats };
  }

  static async getSystemHealth(): Promise<{ health: SystemHealth }> {
    const health: SystemHealth = {
      status: "healthy",
      database: true,
      smsGateway: true,
      paymentGateway: true,
      uptime: 86400 * 7,
    };
    return { health };
  }

  static async listTenants(): Promise<{ tenants: TenantInfo[] }> {
    const today = new Date().toISOString();
    const tenants: TenantInfo[] = [
      {
        id: "tenant_1",
        name: "Station Lavage 1",
        email: "contact@station1.com",
        plan: "pro",
        status: "active",
        createdAt: today,
      },
      {
        id: "tenant_2",
        name: "Station Lavage 2",
        email: "contact@station2.com",
        plan: "basic",
        status: "active",
        createdAt: today,
      },
    ];
    return { tenants };
  }

  static async updateTenantStatus(
    tenantId: string,
    req: UpdateTenantStatusRequest,
  ): Promise<{ success: boolean }> {
    if (!tenantId) {
      throw new Error("ID tenant obligatoire");
    }
    return { success: true };
  }
}
