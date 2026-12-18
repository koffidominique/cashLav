import type { Database } from '../../config/database.js';

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  features: string[];
  maxStations: number;
  maxWashers: number;
  trialDays?: number;
}

export interface Subscription {
  id: string;
  tenantId: string;
  planId: string;
  status: 'active' | 'canceled' | 'past_due' | 'trialing';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialStart?: string;
  trialEnd?: string;
  cancelAt?: string;
  canceledAt?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
}

export interface CreateSubscriptionRequest {
  planId: string;
  trialDays?: number;
}

export interface CancelSubscriptionRequest {
  reason?: string;
}

export interface CreateSupportTicketRequest {
  subject: string;
  message: string;
  priority?: 'low' | 'medium' | 'high';
}

export interface UpdateTicketStatusRequest {
  status: 'open' | 'in_progress' | 'closed';
}

export interface SupportTicket {
  id: string;
  tenantId: string;
  userId: string;
  subject: string;
  message: string;
  priority: 'low' | 'medium' | 'high';
  status: 'open' | 'in_progress' | 'closed';
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export class SubscriptionService {
  // In-memory storage (would be database in production)
  private readonly plansStore: Map<string, SubscriptionPlan> = new Map();
  private readonly subscriptionsStore: Map<string, Subscription> = new Map();
  private readonly ticketsStore: Map<string, SupportTicket> = new Map();

  // Generate IDs
  private generateId(prefix: string): string {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  // --- Existing subscription plans ---

  async listPlans(): Promise<{ plans: SubscriptionPlan[] }> {
    const plans = Array.from(this.plansStore.values());
    if (plans.length > 0) return { plans };

    // Default plans if none stored
    const defaultPlans: SubscriptionPlan[] = [
      {
        id: 'plan_starter',
        name: 'STARTER',
        price: 9900,
        features: [
          'Jusqu\'à 2 stations',
          '5 laveurs',
          'Support email',
        ],
        maxStations: 2,
        maxWashers: 5,
        trialDays: 14,
      },
      {
        id: 'plan_pro',
        name: 'PRO',
        price: 19900,
        features: [
          'Jusqu\'à 5 stations',
          '15 laveurs',
          'Support prioritaire',
          'Rapports avancés',
        ],
        maxStations: 5,
        maxWashers: 15,
        trialDays: 14,
      },
    ];

    for (const plan of defaultPlans) {
      this.plansStore.set(plan.id, plan);
    }

    return { plans: [...this.plansStore.values()] };
  }

  async getSubscription(): Promise<{ subscription: Subscription | null }> {
    for (const sub of this.subscriptionsStore.values()) {
      if (sub.status === 'active') return { subscription: sub };
    }
    return { subscription: null };
  }

  async createSubscription(req: CreateSubscriptionRequest): Promise<{ success: boolean; subscriptionId: string }> {
    const planId = req.planId ?? 'plan_pro';
    const plans = await this.listPlans();
    const plan = plans.plans.find((p) => p.id === planId);

    if (!plan) throw new Error('Plan introuvable');

    const trialDays = req.trialDays ?? plan.trialDays ?? 14;
    const today = new Date().toISOString();
    const periodEnd = new Date(
      Date.now() + (trialDays > 0 ? trialDays * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000),
    ).toISOString();

    // @ts-expect-error - exactOptionalPropertyTypes strict mode issue
    const subscription: Subscription = {
      id: this.generateId('sub'),
      tenantId: 'tenant_1',
      planId,
      status: trialDays > 0 ? 'trialing' : 'active',
      currentPeriodStart: today,
      currentPeriodEnd: periodEnd,
      trialStart: trialDays > 0 ? today : undefined,
      trialEnd: trialDays > 0 ? periodEnd : undefined,
      cancelAt: undefined,
      canceledAt: undefined,
      createdAt: today,
    };

    this.subscriptionsStore.set(subscription.id, subscription);
    return { success: true, subscriptionId: subscription.id };
  }

  async cancelSubscription(req: CancelSubscriptionRequest): Promise<{ success: boolean; subscriptionId: string }> {
    const subscription = await this.getSubscription();
    if (!subscription.subscription) return { success: false, subscriptionId: '' };

    const sub = subscription.subscription;
    sub.status = 'canceled';
    sub.canceledAt = new Date().toISOString();
    sub.updatedAt = new Date().toISOString();
    if (req.reason) sub.updatedAt = new Date().toISOString();

    this.subscriptionsStore.set(sub.id, sub);
    return { success: true, subscriptionId: sub.id };
  }

  // --- Support ticket management ---

  async createSupportTicket(req: CreateSupportTicketRequest): Promise<{ ticket: SupportTicket; ticketId: string }> {
    const ticketId = this.generateId('ticket');
    const today = new Date().toISOString();

    const ticket: SupportTicket = {
      id: ticketId,
      tenantId: 'tenant_1',
      userId: 'user_1',
      subject: req.subject,
      message: req.message,
      priority: req.priority ?? 'medium',
      status: 'open',
      createdAt: today,
      updatedAt: today,
    };

    this.ticketsStore.set(ticketId, ticket);
    return { ticket, ticketId };
  }

  async listTickets(): Promise<{ tickets: SupportTicket[] }> {
    return { tickets: Array.from(this.ticketsStore.values()) };
  }

  async getTicket(ticketId: string): Promise<{ ticket: SupportTicket | null }> {
    const ticket = this.ticketsStore.get(ticketId);
    if (!ticket) return { ticket: null };
    return { ticket };
  }

  async updateTicketStatus(ticketId: string, req: UpdateTicketStatusRequest): Promise<{ success: boolean; ticket: SupportTicket | null }> {
    const ticket = this.ticketsStore.get(ticketId);
    if (!ticket) return { success: false, ticket: null };

    ticket.status = req.status;
    ticket.updatedAt = new Date().toISOString();

    if (req.status === 'closed') {
      ticket.resolvedAt = new Date().toISOString();
    }

    this.ticketsStore.set(ticketId, ticket);
    return { success: true, ticket };
  }

  async listTicketsByPriority(priority: 'low' | 'medium' | 'high'): Promise<{ tickets: SupportTicket[] }> {
    return {
      tickets: Array.from(this.ticketsStore.values()).filter(
        (t) => t.priority === priority,
      ),
    };
  }

  async listTicketsByStatus(status: 'open' | 'in_progress' | 'closed'): Promise<{ tickets: SupportTicket[] }> {
    return {
      tickets: Array.from(this.ticketsStore.values()).filter(
        (t) => t.status === status,
      ),
    };
  }
}
