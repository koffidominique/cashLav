import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Container } from '../container.js';
import { sql } from 'drizzle-orm';
import { requireScope } from '../plugins/authorization.js';
import { validateBody } from '../schemas/tickets.js';
import {
  superadminPlanParamsSchema,
  superadminPlanEntitlementsBodySchema,
  superadminTenantOverrideParamsSchema,
  superadminTenantOverrideBodySchema,
} from '../domains/superadmin-domain.js';
import type { SuperadminPlanCode } from '../modules/subscription/superadmin/types.js';
import { EntitlementsEngine } from '../modules/subscription/entitlements-engine.js';
import { PlanVersioningService } from '../modules/subscription/subscription-versioning.js';
import { UpgradeRulesService } from '../modules/subscription/subscription-upgrade-rules.js';
import { SubscriptionAnalyticsService } from '../modules/subscription/subscription-analytics.js';
import { SuperAdminPlanService } from '../modules/subscription/superadmin/superadmin-plan-service.js';
import { SuperAdminOverrideService } from '../modules/subscription/superadmin/superadmin-override-service.js';

interface ScopedRequest {
  id: string;
  tenantId?: string;
  stationId?: string;
}

function scopedRequest(request: FastifyRequest): ScopedRequest {
  return request as unknown as ScopedRequest;
}

async function requireSuperAdmin(
  db: Container['db'],
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  const identity = (request as { identity?: { subject?: string } | null }).identity;
  if (!identity?.subject) {
    await reply.code(401).send({ error: 'Authentication required', requestId: request.id });
    return false;
  }
  if (!db) {
    await reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
    return false;
  }
  const result = await db.execute(sql`
    SELECT 1 FROM tenant_members
    WHERE user_id = ${identity.subject}::uuid
      AND role = 'SUPERADMIN'
      AND status = 'ACTIVE'
    LIMIT 1
  `);
  if (result.rows.length === 0) {
    await reply.code(403).send({
      error: 'SuperAdmin access required',
      code: 'SUPERADMIN_REQUIRED',
      requestId: request.id,
    });
    return false;
  }
  return true;
}

export function registerSuperAdminRoutes(
  app: FastifyInstance,
  container: Container,
): void {
  const db = container.db;
  const engine = container.entitlementsEngine;
  const planService = db && engine ? new SuperAdminPlanService(db, engine) : null;
  const overrideService = db && engine ? new SuperAdminOverrideService(db, engine) : null;
  const versioningService = db ? new PlanVersioningService(db) : null;
  const upgradeRulesService = db ? new UpgradeRulesService(db) : null;
  const analyticsService = db ? new SubscriptionAnalyticsService(db) : null;

  app.get(
    '/api/v1/superadmin/plans',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'List all subscription plans with entitlements', security: [{ bearerAuth: [] }] },
    },
    async (_request, reply) => {
      if (!planService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: _request.id });
      }
      return reply.code(200).send(planService.listPlans());
    },
  );

  app.get(
    '/api/v1/superadmin/plans/:code',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get a subscription plan by code', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!planService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let code: SuperadminPlanCode;
      try {
        code = superadminPlanParamsSchema.parse(request.params).code;
      } catch {
        return reply.code(400).send({ error: 'Invalid plan code', code: 'INVALID_PLAN_CODE', requestId: request.id });
      }
      const result = planService.getPlan(code);
      if (!result) {
        return reply.code(404).send({ error: 'Plan not found', code: 'PLAN_NOT_FOUND', requestId: request.id });
      }
      return reply.code(200).send(result);
    },
  );

  app.put(
    '/api/v1/superadmin/plans/:code',
    {
      preHandler: [
        app.authenticate,
        requireScope,
        validateBody(superadminPlanEntitlementsBodySchema),
        (req, reply) => requireSuperAdmin(db, req, reply),
      ],
      schema: { summary: 'Update plan entitlements', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!planService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let code: SuperadminPlanCode;
      try {
        code = superadminPlanParamsSchema.parse(request.params).code;
      } catch {
        return reply.code(400).send({ error: 'Invalid plan code', code: 'INVALID_PLAN_CODE', requestId: request.id });
      }
      try {
        const body = request.body as Record<string, unknown>;
        const result = await planService.updateEntitlements(code, body);
        return reply.code(200).send(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Update failed';
        if (message.includes('introuvable')) {
          return reply.code(404).send({ error: message, code: 'PLAN_NOT_FOUND', requestId: request.id });
        }
        return reply.code(400).send({ error: message, code: 'UPDATE_FAILED', requestId: request.id });
      }
    },
  );

  app.post(
    '/api/v1/superadmin/tenants/:id/override',
    {
      preHandler: [
        app.authenticate,
        requireScope,
        validateBody(superadminTenantOverrideBodySchema),
        (req, reply) => requireSuperAdmin(db, req, reply),
      ],
      schema: { summary: 'Apply a plan override to a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!overrideService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      try {
        const { override_data, expires_at } = request.body as {
          override_data: Record<string, unknown>;
          expires_at?: string | null;
        };
        const result = await overrideService.applyOverride(id, override_data, expires_at ?? null);
        await engine?.invalidateEntitlementsCache(id);
        return reply.code(200).send(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Override failed';
        if (message.includes('introuvable')) {
          return reply.code(404).send({ error: message, code: 'TENANT_NOT_FOUND', requestId: request.id });
        }
        return reply.code(400).send({ error: message, code: 'OVERRIDE_FAILED', requestId: request.id });
      }
    },
  );

  app.delete(
    '/api/v1/superadmin/tenants/:id/override',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Remove a plan override from a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!overrideService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const result = await overrideService.deleteOverride(id);
      await engine?.invalidateEntitlementsCache(id);
      return reply.code(200).send(result);
    },
  );

  app.get(
    '/api/v1/superadmin/tenants/:id/entitlements',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get effective entitlements for a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!overrideService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const result = await overrideService.getEffectiveEntitlements(id);
      return reply.code(200).send(result);
    },
  );

  // --- Plan Versioning ---

  app.get(
    '/api/v1/superadmin/tenants/:id/plan-versions',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'List plan version history for a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!versioningService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const history = await versioningService.getPlanVersionHistory(id);
      return reply.code(200).send({ versions: history });
    },
  );

  app.get(
    '/api/v1/superadmin/plan-versions/:versionId',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get a specific plan version', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!versioningService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      const { versionId } = request.params as { versionId: string };
      const version = await versioningService.getPlanVersion(versionId);
      if (!version) {
        return reply.code(404).send({ error: 'Plan version not found', code: 'PLAN_VERSION_NOT_FOUND', requestId: request.id });
      }
      return reply.code(200).send(version);
    },
  );

  app.post(
    '/api/v1/superadmin/tenants/:id/plan-versions',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Record a new plan version for a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!versioningService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const body = request.body as { planCode: string; changedBy?: string; reason?: string };
      const version = await versioningService.recordPlanVersion(id, body.planCode, body.changedBy, body.reason);
      await engine?.invalidateEntitlementsCache(id);
      return reply.code(201).send(version);
    },
  );

  app.post(
    '/api/v1/superadmin/tenants/:id/plan-versions/rollback',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Rollback a tenant to a previous plan version', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!versioningService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const body = request.body as { versionId: string; changedBy?: string };
      const version = await versioningService.rollbackToVersion(id, body.versionId, body.changedBy);
      await engine?.invalidateEntitlementsCache(id);
      return reply.code(200).send(version);
    },
  );

  app.get(
    '/api/v1/superadmin/plan-versions/compare',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Compare two plan versions', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!versioningService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      const { from, to } = request.query as { from: string; to: string };
      if (!from || !to) {
        return reply.code(400).send({ error: 'Missing from/to version parameters', code: 'MISSING_VERSION_PARAMS', requestId: request.id });
      }
      const comparison = await versioningService.compareVersions(from, to);
      return reply.code(200).send(comparison);
    },
  );

  // --- Upgrade Rules ---

  app.get(
    '/api/v1/superadmin/tenants/:id/upgrade-rules',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get upgrade rules for a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!upgradeRulesService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const rule = await upgradeRulesService.getOrCreateRule(id);
      return reply.code(200).send(rule);
    },
  );

  app.put(
    '/api/v1/superadmin/tenants/:id/upgrade-rules',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Update upgrade rules for a tenant', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!upgradeRulesService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const body = request.body as {
        minMonthsActive?: number;
        minCashSessions?: number;
        noUnpaidExpenses?: boolean;
        allowedTargetPlans?: string[];
        active?: boolean;
      };
      const rule = await upgradeRulesService.updateRule(id, body);
      return reply.code(200).send(rule);
    },
  );

  app.post(
    '/api/v1/superadmin/tenants/:id/upgrade-rules/validate',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Validate if a tenant can upgrade to a target plan', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      if (!upgradeRulesService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: request.id });
      }
      let id: string;
      try {
        id = superadminTenantOverrideParamsSchema.parse(request.params).id;
      } catch {
        return reply.code(400).send({ error: 'Invalid tenant id', code: 'INVALID_TENANT_ID', requestId: request.id });
      }
      const body = request.body as { targetPlanCode: string };
      const result = await upgradeRulesService.validateUpgrade(id, body.targetPlanCode);
      return reply.code(200).send(result);
    },
  );

  // --- Analytics ---

  app.get(
    '/api/v1/superadmin/analytics/plan-usage',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get plan usage report across all tenants', security: [{ bearerAuth: [] }] },
    },
    async (_request, reply) => {
      if (!analyticsService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: _request.id });
      }
      const report = await analyticsService.getPlanUsageReport();
      return reply.code(200).send(report);
    },
  );

  app.get(
    '/api/v1/superadmin/analytics/feature-adoption',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get feature adoption rates by plan', security: [{ bearerAuth: [] }] },
    },
    async (_request, reply) => {
      if (!analyticsService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: _request.id });
      }
      const adoption = await analyticsService.getFeatureAdoptionByPlan();
      return reply.code(200).send(adoption);
    },
  );

  app.get(
    '/api/v1/superadmin/analytics/upgrade-predictions',
    {
      preHandler: [app.authenticate, requireScope, (req, reply) => requireSuperAdmin(db, req, reply)],
      schema: { summary: 'Get upgrade predictions for tenants at plan limits', security: [{ bearerAuth: [] }] },
    },
    async (_request, reply) => {
      if (!analyticsService) {
        return reply.code(503).send({ error: 'Database unavailable', requestId: _request.id });
      }
      const predictions = await analyticsService.predictUpgrades();
      return reply.code(200).send(predictions);
    },
  );
}
