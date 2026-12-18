import {
  DEFAULT_SUBSCRIPTION_PLANS,
  type CancelSubscriptionRequest,
  type CreateSubscriptionRequest,
  type CreateSupportTicketRequest,
  type Subscription,
  type SubscriptionPlan,
  type SupportTicket,
  type UpdateTicketStatusRequest,
} from './subscription-types.js';

export type {
  CancelSubscriptionRequest,
  CreateSubscriptionRequest,
  CreateSupportTicketRequest,
  Subscription,
  SubscriptionPlan,
  SupportTicket,
  UpdateTicketStatusRequest,
} from './subscription-types.js';

export class SubscriptionService {
  private readonly plansStore: Map<string, SubscriptionPlan> = new Map();
  private readonly subscriptionsStore: Map<string, Subscription> = new Map();
  private readonly ticketsStore: Map<string, SupportTicket> = new Map();

  private generateId(prefix: string): string {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async listPlans(): Promise<{ plans: SubscriptionPlan[] }> {
    const plans = Array.from(this.plansStore.values());
    if (plans.length > 0) return { plans };

    for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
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

    const subscription: Subscription = {
      id: this.generateId('sub'),
      tenantId: 'tenant_1',
      planId,
      status: trialDays > 0 ? 'trialing' : 'active',
      currentPeriodStart: today,
      currentPeriodEnd: periodEnd,
      ...(trialDays > 0 ? { trialStart: today, trialEnd: periodEnd } : {}),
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
      tickets: Array.from(this.ticketsStore.values()).filter((t) => t.priority === priority),
    };
  }

  async listTicketsByStatus(status: 'open' | 'in_progress' | 'closed'): Promise<{ tickets: SupportTicket[] }> {
    return {
      tickets: Array.from(this.ticketsStore.values()).filter((t) => t.status === status),
    };
  }
}
