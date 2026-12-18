import { expect, it, vi } from 'vitest';
import type { FastifyReply } from 'fastify';
import { sendCashError } from '../src/routes/cash-support.js';

it('traduit uniquement la violation PostgreSQL de caisse ouverte, même enveloppée par Drizzle', () => {
  const reply = { code: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis() } as unknown as FastifyReply;
  sendCashError(reply, { cause: { code: '23505', constraint: 'uq_cash_session_open' } }, 'request');
  expect(reply.code).toHaveBeenLastCalledWith(409);
  expect(reply.send).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'CASH_SESSION_ALREADY_OPEN' }));
  sendCashError(reply, { cause: { code: '23505', constraint: 'another_index' } }, 'request');
  expect(reply.code).toHaveBeenLastCalledWith(503);
});
