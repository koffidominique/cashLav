export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  features: string[];
  maxStations: number;
  maxWashers: number;
}

export interface Subscription {
  id: string;
  tenantId: string;
  planId: string;
  status: "active" | "canceled" | "past_due";
  currentPeriodEnd: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  tenantId: string;
  userId: string;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "closed";
  priority: "low" | "medium" | "high";
  createdAt: string;
}

export interface CreateSubscriptionRequest {
  planId: string;
}

export interface CancelSubscriptionRequest {
  reason?: string;
}

export interface CreateSupportTicketRequest {
  subject: string;
  message: string;
  priority?: "low" | "medium" | "high";
}

export interface UpdateTicketStatusRequest {
  status: "open" | "in_progress" | "closed";
}

export class SubscriptionService {
  static async listPlans(): Promise<{ plans: SubscriptionPlan[] }> {
    const plans: SubscriptionPlan[] = [
      {
        id: "plan_basic",
        name: "Basique",
        price: 9900,
        features: ["Jusqu'à 2 stations", "5 laveurs", "Support email"],
        maxStations: 2,
        maxWashers: 5,
      },
      {
        id: "plan_pro",
        name: "Professionnel",
        price: 19900,
        features: [
          "Jusqu'à 5 stations",
          "15 laveurs",
          "Support prioritaire",
          "Rapports avancés",
        ],
        maxStations: 5,
        maxWashers: 15,
      },
    ];
    return { plans };
  }

  static async getSubscription(): Promise<{
    subscription: Subscription | null;
  }> {
    const today = new Date().toISOString();
    const subscription: Subscription = {
      id: "sub_1",
      tenantId: "tenant_1",
      planId: "plan_pro",
      status: "active",
      currentPeriodEnd: new Date(
        Date.now() + 30 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      createdAt: today,
    };
    return { subscription };
  }

  static async createSubscription(
    req: CreateSubscriptionRequest,
  ): Promise<{ success: boolean; subscriptionId: string }> {
    if (!req.planId) {
      throw new Error("ID du plan obligatoire");
    }
    return { success: true, subscriptionId: "sub_new_" + Date.now() };
  }

  static async cancelSubscription(
    req: CancelSubscriptionRequest,
  ): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async listTickets(): Promise<{ tickets: SupportTicket[] }> {
    const today = new Date().toISOString();
    const tickets: SupportTicket[] = [
      {
        id: "ticket_1",
        tenantId: "tenant_1",
        userId: "user_1",
        subject: "Problème de connexion",
        message: "Je n'arrive pas à me connecter à l'application",
        status: "open",
        priority: "medium",
        createdAt: today,
      },
    ];
    return { tickets };
  }

  static async createTicket(
    req: CreateSupportTicketRequest,
  ): Promise<{ success: boolean; ticketId: string }> {
    if (!req.subject || !req.message) {
      throw new Error("Sujet et message obligatoires");
    }
    return { success: true, ticketId: "ticket_new_" + Date.now() };
  }

  static async updateTicketStatus(
    ticketId: string,
    req: UpdateTicketStatusRequest,
  ): Promise<{ success: boolean }> {
    if (!ticketId) {
      throw new Error("ID ticket obligatoire");
    }
    return { success: true };
  }
}
