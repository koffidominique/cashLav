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

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan_starter',
    name: 'STARTER',
    price: 9900,
    features: ["Jusqu'à 2 stations", '5 laveurs', 'Support email'],
    maxStations: 2,
    maxWashers: 5,
    trialDays: 14,
  },
  {
    id: 'plan_pro',
    name: 'PRO',
    price: 19900,
    features: ["Jusqu'à 5 stations", '15 laveurs', 'Support prioritaire', 'Rapports avancés'],
    maxStations: 5,
    maxWashers: 15,
    trialDays: 14,
  },
];
