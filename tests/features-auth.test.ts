import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { computeAnalyticsOverview } from '../src/server/analytics.ts';
import { scopeIdentity, verifySupabaseToken } from '../src/server/auth.ts';
import { applyLeaveToWeeklyShifts, buildWeekDates, generateWeeklyRotationForStation, getMondayISO, isValidISODate } from '../src/server/planning.ts';
import { createDefaultSmsConfig, detectIvorianCarrier, renderVehicleReadySms, simulateIvorianSmsDispatch } from '../src/server/smsGateway.ts';
import { canTransitionTicket, createInitialState, createProductionState } from '../src/server/store.ts';

const station = { id: 'st-test', tenantId: 'tenant-test', code: 'TEST', name: 'Cocody Test', commune: 'Cocody', isActive: true, createdAt: '2026-12-16T00:00:00.000Z' };
const signer = 'test-only-signature-key-not-for-production';
function token(overrides: Record<string, unknown> = {}, key = signer) {
  const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'user-test', email: 'test@example.ci', role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now()/1000)+300, app_metadata: { erp_role: 'STATION_MANAGER', tenant_id: 'tenant-test', station_id: 'st-test' }, ...overrides })).toString('base64url');
  const data = `${head}.${payload}`;
  return `${data}.${createHmac('sha256',key).update(data).digest('base64url')}`;
}

test('SMS CI : numéros Orange, MTN, Moov et rejets internationaux/fixes', () => {
  assert.deepEqual(detectIvorianCarrier('+225 07 01 02 03 04'), { valid: true, normalizedPhone: '+225 07 01 02 03 04', carrierLabel: 'Orange CI' });
  assert.equal(detectIvorianCarrier('00225 05 01 02 03 04').carrierLabel, 'MTN CI');
  assert.equal(detectIvorianCarrier('0101020304').carrierLabel, 'Moov Africa CI');
  assert.equal(detectIvorianCarrier('+33123456789').valid, false);
  assert.equal(detectIvorianCarrier('+225 27 01 02 03 04').valid, false);
});

test('SMS simulé : livraison, coût, échec forcé et numéro invalide', () => {
  const config = { ...createDefaultSmsConfig('tenant-test'), simulateFailureRatePercent: 25 };
  const base = { config, tenantId: 'tenant-test', station, recipientPhone: '0701020304', clientName: 'Awa', messageBody: 'Prêt', triggerType: 'AUTO_VEHICLE_READY' as const, triggeredBy: 'test', forceRandomRoll: 50 };
  const success = simulateIvorianSmsDispatch(base);
  assert.equal(success.status, 'DELIVERED'); assert.equal(success.costFCFA, 25); assert.equal(success.deliveryReceiptCode, 'DELIVRD');
  const failure = simulateIvorianSmsDispatch({ ...base, forceRandomRoll: 1 });
  assert.equal(failure.status, 'FAILED'); assert.equal(failure.costFCFA, 0); assert.equal(failure.deliveryReceiptCode, 'ERR_CARRIER_TIMEOUT');
  assert.equal(simulateIvorianSmsDispatch({ ...base, recipientPhone: '+225' }).deliveryReceiptCode, 'ERR_INVALID_MSISDN');
});

test('SMS : modèle personnalisé et machine à états de fin de lavage', () => {
  assert.equal(renderVehicleReadySms('{client}|{plaque}|{station}|{montant}', { clientName:'Awa',vehicleModel:'Toyota',licensePlate:'AA-1',stationName:'Cocody',ticketNumber:'WF-1',totalFCFA:5000 }).replace(/\u202f/g,' '), 'Awa|AA-1|Cocody|5 000 FCFA');
  assert.equal(canTransitionTicket('EN_LAVAGE','FINITION'), true);
  assert.equal(canTransitionTicket('FINITION','PRET_A_ENCAISSER'), true);
  assert.equal(canTransitionTicket('EN_LAVAGE','PRET_A_ENCAISSER'), true);
});

test('Planning : lundi ISO, validation réelle, rotation et congés approuvés', () => {
  assert.equal(getMondayISO('2026-12-20'), '2026-12-14');
  assert.equal(isValidISODate('2026-02-30'), false);
  assert.equal(buildWeekDates('2026-12-20').length, 7);
  const state = createInitialState();
  const washers = state.washers.filter(w=>w.stationId==='st-cocody');
  const leave = { id:'lv-test',tenantId:'tenant-lagunes',stationId:'st-cocody',washerId:washers[0].id,leaveType:'CONGE_ANNUEL' as const,startDateISO:'2026-12-16',endDateISO:'2026-12-17',reason:'Congé',status:'APPROUVE' as const,createdAt:'2026-12-16T00:00:00Z' };
  const shifts = generateWeeklyRotationForStation({ tenantId:'tenant-lagunes',stationId:'st-cocody',weekStartISO:'2026-12-16',washers,approvedLeaves:[leave],mode:'MATIN_SOIR_ALTERNE',actorEmail:'test' });
  assert.equal(shifts.length, washers.length*7);
  assert.equal(shifts.find(s=>s.washerId===washers[0].id && s.dateISO==='2026-12-16')?.attendance,'CONGE');
  state.weeklyShifts = [];
  assert.equal(applyLeaveToWeeklyShifts(state,leave,'test'),2);
  assert.equal(state.weeklyShifts.every(s=>s.shiftType==='CONGE_ANNUEL' && s.attendance==='CONGE'),true);
});

test('Mode sécurisé : aucune donnée de démonstration injectée', () => {
  const production = createProductionState();
  assert.equal(production.tenants.length,0); assert.equal(production.stations.length,0); assert.equal(production.tickets.length,0); assert.equal(production.smsLogs.length,0); assert.equal(production.weeklyShifts.length,0);
});

test('JWT Supabase : signature, expiration, rôle, audience et station', async () => {
  const previous = process.env.SUPABASE_JWT_SECRET; process.env.SUPABASE_JWT_SECRET = signer;
  try {
    const identity = await verifySupabaseToken(token());
    assert.equal(identity.actorRole,'STATION_MANAGER'); assert.equal(identity.stationId,'st-test');
    assert.deepEqual(scopeIdentity(identity,'',''),{tenantId:'tenant-test',stationId:'st-test'});
    assert.throws(()=>scopeIdentity(identity,'other','st-test'),/entreprise/i);
    assert.throws(()=>scopeIdentity(identity,'tenant-test','other'),/station/i);
    await assert.rejects(verifySupabaseToken(token({},'wrong')),/signature/i);
    await assert.rejects(verifySupabaseToken(token({exp:1})),/expir/i);
    await assert.rejects(verifySupabaseToken(token({aud:'anon'})),/audience/i);
    await assert.rejects(verifySupabaseToken(token({role:'anon'})),/rôle/i);
    await assert.rejects(verifySupabaseToken(token({app_metadata:{erp_role:'INCONNU',tenant_id:'tenant-test'}})),/rôle/i);
    const multi = await verifySupabaseToken(token({app_metadata:{erp_role:'TENANT_ADMIN',tenant_id:'tenant-test',station_ids:['st-test','st-two']}}));
    assert.equal(multi.stationId,'st-test'); assert.deepEqual(scopeIdentity(multi,'','st-two'),{tenantId:'tenant-test',stationId:'st-two'});
  } finally { if(previous===undefined) delete process.env.SUPABASE_JWT_SECRET; else process.env.SUPABASE_JWT_SECRET=previous; }
});

test('Analytics sécurisée : comparatif et agrégation limités aux stations autorisées', () => {
  const state=createInitialState(); const overview=computeAnalyticsOverview(state,'tenant-lagunes','ALL','7d',['st-cocody']); assert.equal(overview.stationComparison.length,1); assert.equal(overview.stationComparison[0].stationId,'st-cocody'); assert.equal(overview.kpis.cashCollectedFCFA,computeAnalyticsOverview(state,'tenant-lagunes','st-cocody','7d').kpis.cashCollectedFCFA);
});
