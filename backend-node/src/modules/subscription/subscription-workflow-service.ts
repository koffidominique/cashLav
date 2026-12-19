import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import {
  SUBSCRIPTION_PLANS,
  EntitlementLimitError,
  FeatureAccessDeniedError,
  EntitlementsEngine,
  type SubscriptionPlan,
} from "./entitlements-engine.js";

export type SubscriptionStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "APPROVED"
  | "ACTIVE"
  | "EXPIRING_SOON"
  | "EXPIRED"
  | "SUSPENDED"
  | "REJECTED"
  | "CANCELLED";
export type SubscriptionRequestType = "NEW" | "RENEWAL" | "UPGRADE" | "DOWNGRADE";
export type PaymentMethod = "CASH" | "MOBILE_MONEY" | "BANK_TRANSFER";

export interface SubscriptionRequest {
  id: string;
  tenantId: string;
  requestedPlanCode: string;
  requestType: SubscriptionRequestType;
  status: SubscriptionStatus;
  reason?: string;
  rejectionReason?: string;
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  approvedAt?: string;
  paymentRecordedAt?: string;
  paymentMethod?: PaymentMethod;
  paymentReference?: string;
  amountFCFA?: number;
}

export interface Subscription {
  id: string;
  tenantId: string;
  planCode: string;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialStart?: string;
  trialEnd?: string;
  gracePeriodEnd?: string;
  createdAt: string;
  updatedAt?: string;
  canceledAt?: string;
  cancelReason?: string;
}

export class SubscriptionWorkflowError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export class SubscriptionWorkflowService {
  constructor(
    private readonly db: Database,
    private readonly entitlementsEngine: EntitlementsEngine,
  ) {}

  private generateId(prefix: string): string {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async createSubscriptionRequest(
    tenantId: string,
    planCode: string,
    requestType: SubscriptionRequestType = "NEW",
  ): Promise<SubscriptionRequest> {
    const plan = SUBSCRIPTION_PLANS.find((p) => p.code === planCode);
    if (!plan)
      throw new SubscriptionWorkflowError(
        "INVALID_PLAN",
        `Plan ${planCode} introuvable`,
      );

    const existingActive = await this.getActiveSubscription(tenantId);
    if (existingActive && requestType === "NEW") {
      throw new SubscriptionWorkflowError(
        "EXISTING_SUBSCRIPTION",
        "Un abonnement actif existe déjà",
      );
    }

    const request: SubscriptionRequest = {
      id: this.generateId("sub_req"),
      tenantId,
      requestedPlanCode: planCode,
      requestType,
      status: "PENDING_REVIEW",
      requestedAt: new Date().toISOString(),
      amountFCFA: plan.priceFCFA,
    };

    await this.db.execute(sql`
      INSERT INTO subscription_requests (id, tenant_id, requested_plan_code, request_type, status, requested_at, amount_fcfa)
      VALUES (${request.id}, ${tenantId}, ${planCode}, ${requestType}, 'PENDING_REVIEW', ${request.requestedAt}, ${plan.priceFCFA})
    `);

    return request;
  }

  async listPendingRequests(): Promise<SubscriptionRequest[]> {
    const result = await this.db.execute(sql`
      SELECT * FROM subscription_requests WHERE status = 'PENDING_REVIEW' ORDER BY requested_at ASC
    `);
    return result.rows as unknown as SubscriptionRequest[];
  }

  async reviewRequest(
    requestId: string,
    reviewedBy: string,
    approved: boolean,
    rejectionReason?: string,
  ): Promise<SubscriptionRequest> {
    const result = await this.db.execute(sql`
      UPDATE subscription_requests
      SET status = ${approved ? "APPROVED" : "REJECTED"},
          reviewed_at = NOW(),
          reviewed_by = ${reviewedBy},
          rejection_reason = ${rejectionReason || null}
      WHERE id = ${requestId}
      RETURNING *
    `);

    const row = result.rows[0]!;
    if (!row)
      throw new SubscriptionWorkflowError(
        "REQUEST_NOT_FOUND",
        "Demande introuvable",
      );

    if (approved) {
      await this.activateSubscriptionFromRequest(row as unknown as SubscriptionRequest);
    }

    return row as unknown as SubscriptionRequest;
  }

  async recordPayment(
    requestId: string,
    paymentMethod: PaymentMethod,
    paymentReference: string,
    amountFCFA: number,
  ): Promise<void> {
    await this.db.execute(sql`
      UPDATE subscription_requests
      SET payment_recorded_at = NOW(),
          payment_method = ${paymentMethod},
          payment_reference = ${paymentReference},
          amount_fcfa = ${amountFCFA}
      WHERE id = ${requestId}
    `);
  }

  private async activateSubscriptionFromRequest(
    request: SubscriptionRequest,
  ): Promise<void> {
    const plan = SUBSCRIPTION_PLANS.find(
      (p) => p.code === request.requestedPlanCode,
    );
    if (!plan)
      throw new SubscriptionWorkflowError(
        "INVALID_PLAN",
        `Plan ${request.requestedPlanCode} introuvable`,
      );

    const today = new Date();
    const periodEnd = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
    const gracePeriodEnd = new Date(
      periodEnd.getTime() + 3 * 24 * 60 * 60 * 1000,
    );

    const subscription: Subscription = {
      id: this.generateId("sub"),
      tenantId: request.tenantId,
      planCode: request.requestedPlanCode,
      status: "ACTIVE",
      currentPeriodStart: today.toISOString(),
      currentPeriodEnd: periodEnd.toISOString(),
      gracePeriodEnd: gracePeriodEnd.toISOString(),
      createdAt: today.toISOString(),
    };

    await this.db.execute(sql`
      INSERT INTO subscriptions (id, tenant_id, plan_code, status, current_period_start, current_period_end, grace_period_end, created_at)
      VALUES (${subscription.id}, ${request.tenantId}, ${request.requestedPlanCode}, 'ACTIVE', ${subscription.currentPeriodStart}, ${subscription.currentPeriodEnd}, ${subscription.gracePeriodEnd}, ${subscription.createdAt})
    `);

    await this.db.execute(sql`
      UPDATE tenants SET plan_code = ${request.requestedPlanCode}, updated_at = NOW() WHERE id = ${request.tenantId}
    `);

    await this.db.execute(sql`
      UPDATE subscription_requests SET approved_at = NOW() WHERE id = ${request.id}
    `);
  }

  async getActiveSubscription(tenantId: string): Promise<Subscription | null> {
    const result = await this.db.execute(sql`
      SELECT * FROM subscriptions WHERE tenant_id = ${tenantId} AND status = 'ACTIVE' ORDER BY current_period_end DESC LIMIT 1
    `);
    return (result.rows[0] as unknown as Subscription | null) ?? null;
  }

  async checkExpiringSubscriptions(): Promise<Subscription[]> {
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const result = await this.db.execute(sql`
      SELECT * FROM subscriptions
      WHERE status = 'ACTIVE' AND current_period_end <= ${sevenDaysFromNow.toISOString()}
    `);

    const expiring = result.rows as unknown as Subscription[];
    for (const sub of expiring) {
      await this.db.execute(sql`
        UPDATE subscriptions SET status = 'EXPIRING_SOON' WHERE id = ${sub.id}
      `);
    }
    return expiring;
  }

  async processExpiredSubscriptions(): Promise<Subscription[]> {
    const now = new Date();
    const result = await this.db.execute(sql`
      SELECT * FROM subscriptions
      WHERE status IN ('ACTIVE', 'EXPIRING_SOON') AND current_period_end <= ${now.toISOString()}
    `);

    const expired = result.rows as unknown as Subscription[];
    for (const sub of expired) {
      await this.db.execute(sql`
        UPDATE subscriptions SET status = 'EXPIRED', updated_at = NOW() WHERE id = ${sub.id}
      `);
    }
    return expired;
  }

  async cancelSubscription(tenantId: string, reason: string): Promise<void> {
    const active = await this.getActiveSubscription(tenantId);
    if (!active)
      throw new SubscriptionWorkflowError(
        "NO_ACTIVE_SUBSCRIPTION",
        "Aucun abonnement actif",
      );

    await this.db.execute(sql`
      UPDATE subscriptions
      SET status = 'CANCELLED', canceled_at = NOW(), cancel_reason = ${reason}, updated_at = NOW()
      WHERE id = ${active.id}
    `);
  }

  async getSubscriptionHistory(tenantId: string): Promise<Subscription[]> {
    const result = await this.db.execute(sql`
      SELECT * FROM subscriptions WHERE tenant_id = ${tenantId} ORDER BY created_at DESC
    `);
    return result.rows as unknown as Subscription[];
  }

  async getRequestHistory(tenantId: string): Promise<SubscriptionRequest[]> {
    const result = await this.db.execute(sql`
      SELECT * FROM subscription_requests WHERE tenant_id = ${tenantId} ORDER BY requested_at DESC
    `);
    return result.rows as unknown as SubscriptionRequest[];
  }

  async upgradeSubscription(
    tenantId: string,
    targetPlanCode: string,
    reviewedBy: string,
    notes?: string,
  ): Promise<{
    success: boolean;
    message: string;
    newPlan: SubscriptionPlan | null;
    savings: { monthly: number; annual: number };
  }> {
    const targetPlan = this.entitlementsEngine.getPlanByCode(targetPlanCode);
    if (!targetPlan) {
      return {
        success: false,
        message: "Plan cible introuvable",
        newPlan: null,
        savings: { monthly: 0, annual: 0 },
      };
    }

    const compatibility = await this.entitlementsEngine.validatePlanCompatibility(
      tenantId,
      targetPlanCode,
    );
    if (!compatibility.compatible) {
      return {
        success: false,
        message: compatibility.message,
        newPlan: null,
        savings: { monthly: 0, annual: 0 },
      };
    }

    // Capture the current plan BEFORE activation, so savings reflect the
    // actual upgrade (old plan → new plan).
    const currentPlanCode = (
      await this.db.execute(sql`SELECT plan_code FROM tenants WHERE id = ${tenantId} LIMIT 1`)
    ).rows[0]?.plan_code ?? "STARTER";

    const request = await this.createSubscriptionRequest(
      tenantId,
      targetPlanCode,
      "UPGRADE",
    );

    await this.reviewRequest(request.id, reviewedBy, true, notes || "Mise à niveau validée");

    // reviewRequest already activated the subscription when approved; do not
    // activate twice.

    const savings = this.entitlementsEngine.calculateUpgradeSavings(
      String(currentPlanCode),
      targetPlanCode,
    );

    return { success: true, message: "Mise à niveau effectuée", newPlan: targetPlan, savings };
  }

  async processManualSubscriptionPayment(
    tenantId: string,
    amountFCFA: number,
    paymentMethod: PaymentMethod,
    paymentReference: string,
  ): Promise<void> {
    const active = await this.getActiveSubscription(tenantId);
    if (!active) {
      throw new SubscriptionWorkflowError(
        "NO_ACTIVE_SUBSCRIPTION",
        "Aucun abonnement actif",
      );
    }

    await this.db.execute(sql`
      UPDATE subscriptions
      SET updated_at = NOW()
      WHERE id = ${active.id}
    `);
  }
}
