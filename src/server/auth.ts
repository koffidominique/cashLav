import { createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import type { UserRole } from '../types/erp.ts';

export type AuthMode = 'demo' | 'supabase';
export interface AuthIdentity { subject: string; email: string; actorRole: UserRole; tenantId: string; stationId: string; stationIds: string[]; tenantName?: string; stationName?: string; stationCode?: string; commune?: string; planCode?: string }
interface Claims { sub?: string; email?: string; exp?: number; nbf?: number; iss?: string; aud?: string | string[]; role?: string; tenant_id?: string; station_id?: string; app_metadata?: Record<string, unknown> }
interface JWK { kid: string; kty: string; alg?: string; crv?: string; n?: string; e?: string; x?: string; y?: string }
const ROLES: UserRole[] = ['SUPERADMIN','TENANT_ADMIN','STATION_MANAGER','CASHIER'];
let jwks: { keys: JWK[]; fetched: number } | undefined;

export function authMode(): AuthMode {
  const explicit = process.env.AUTH_MODE?.toLowerCase();
  if (explicit === 'demo' && process.env.NODE_ENV !== 'production') return 'demo';
  if (explicit === 'supabase' || process.env.NODE_ENV === 'production' || (process.env.SUPABASE_URL && (process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_JWT_SECRET))) return 'supabase';
  return 'demo';
}
export function supabaseURL(): string { return (process.env.SUPABASE_URL || '').replace(/\/$/, ''); }
export function supabasePublicKey(): string { return process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || ''; }
export function authConfigured(): boolean { return Boolean(supabaseURL() && supabasePublicKey()); }

async function getJWK(kid: string): Promise<JWK | undefined> {
  if (!supabaseURL()) return undefined;
  if (!jwks || Date.now()-jwks.fetched>300000 || (kid && !jwks.keys.some(k=>k.kid===kid))) {
    const res = await fetch(`${supabaseURL()}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error('JWKS Supabase indisponible');
    const data = await res.json() as { keys?: JWK[] };
    jwks = { keys: data.keys || [], fetched: Date.now() };
  }
  return jwks.keys.find(k=>k.kid===kid);
}

function decode(segment: string): Buffer { return Buffer.from(segment, 'base64url'); }
export async function verifySupabaseToken(token: string): Promise<AuthIdentity> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('JWT invalide');
  const header = JSON.parse(decode(parts[0]).toString()) as { alg?: string; kid?: string };
  const claims = JSON.parse(decode(parts[1]).toString()) as Claims;
  const signature = decode(parts[2]);
  const data = Buffer.from(`${parts[0]}.${parts[1]}`);
  if (header.alg === 'HS256') {
    if (!process.env.SUPABASE_JWT_SECRET) throw new Error('Secret JWT non configuré');
    const expected = createHmac('sha256', process.env.SUPABASE_JWT_SECRET).update(data).digest();
    if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) throw new Error('Signature JWT invalide');
  } else if (header.alg === 'RS256' || header.alg === 'ES256') {
    const key = await getJWK(header.kid || '');
    if (!key || (header.alg === 'RS256' ? key.kty !== 'RSA' : key.kty !== 'EC' || key.crv !== 'P-256')) throw new Error('Clé JWT inconnue');
    const publicKey = createPublicKey({ key: key as unknown as import('node:crypto').JsonWebKey, format: 'jwk' });
    const options = header.alg === 'ES256' ? { key: publicKey, dsaEncoding: 'ieee-p1363' as const } : publicKey;
    if (header.alg === 'RS256' && !verify('RSA-SHA256', data, options, signature)) throw new Error('Signature JWT invalide');
    if (header.alg === 'ES256' && !verify('SHA256', data, options, signature)) throw new Error('Signature JWT invalide');
  } else throw new Error('Algorithme JWT non autorisé');
  const now = Math.floor(Date.now()/1000);
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.exp !== 'number' || claims.exp <= now || (claims.nbf !== undefined && (typeof claims.nbf !== 'number' || claims.nbf > now))) throw new Error('JWT expiré ou sans sujet');
  if (supabaseURL() && claims.iss && claims.iss !== `${supabaseURL()}/auth/v1`) throw new Error('Émetteur JWT invalide');
  if (!claims.aud || (Array.isArray(claims.aud) ? !claims.aud.includes('authenticated') : claims.aud !== 'authenticated')) throw new Error('Audience JWT invalide');
  if (claims.role !== 'authenticated') throw new Error('Rôle JWT invalide');
  const meta = claims.app_metadata || {};
  const role = (meta.erp_role || meta.role) as UserRole;
  if (!ROLES.includes(role)) throw new Error('Rôle ERP non attribué');
  const tenantId = String(meta.tenant_id || claims.tenant_id || '');
  const stationIds = Array.isArray(meta.station_ids) ? meta.station_ids.filter((s): s is string => typeof s === 'string') : [];
  const stationId = String(meta.station_id || claims.station_id || stationIds[0] || '');
  if (!tenantId && role !== 'SUPERADMIN') throw new Error('Entreprise non attribuée');
  return { subject: claims.sub, email: claims.email || '', actorRole: role, tenantId, stationId, stationIds, tenantName: typeof meta.tenant_name === 'string' ? meta.tenant_name : undefined, stationName: typeof meta.station_name === 'string' ? meta.station_name : undefined, stationCode: typeof meta.station_code === 'string' ? meta.station_code : undefined, commune: typeof meta.commune === 'string' ? meta.commune : undefined, planCode: typeof meta.plan_code === 'string' ? meta.plan_code : undefined };
}

export async function supabaseAuthRequest(path: string, body: unknown, token?: string): Promise<{ status: number; data: Record<string, any> }> {
  if (!supabaseURL() || !supabasePublicKey()) return { status: 503, data: { error: 'Supabase Auth non configuré (URL et clé publique requises).' } };
  const headers: Record<string,string> = { 'Content-Type':'application/json', apikey:supabasePublicKey() };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${supabaseURL()}/auth/v1/${path}`, { method:'POST', headers, body: JSON.stringify(body), signal:AbortSignal.timeout(10000) });
    const data = await res.json().catch(()=>({}));
    return { status:res.status, data };
  } catch { return { status:503, data:{ error:'Supabase Auth indisponible.' } }; }
}

export function scopeIdentity(id: AuthIdentity, requestedTenant: string, requestedStation: string): { tenantId: string; stationId: string } {
  const tenantId = requestedTenant || id.tenantId;
  if (id.actorRole !== 'SUPERADMIN' && id.tenantId && tenantId !== id.tenantId) throw new Error('Entreprise non autorisée');
  if (!tenantId) throw new Error('Entreprise non attribuée');
  const stationId = requestedStation || id.stationId;
  if (id.stationId && stationId && stationId !== id.stationId && !id.stationIds.length) throw new Error('Station non autorisée');
  if (id.stationIds.length && stationId && !id.stationIds.includes(stationId)) throw new Error('Station non autorisée');
  return { tenantId, stationId };
}
