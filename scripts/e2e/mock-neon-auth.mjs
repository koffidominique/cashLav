#!/usr/bin/env node
/**
 * Neon Auth simulé (HTTPS + JWKS RS256) pour la validation navigateur locale.
 * Usage : bash scripts/e2e/make-tls-certs.sh && node scripts/e2e/mock-neon-auth.mjs
 * Jamais destiné à la production : jetons signés localement, utilisateurs en mémoire.
 */
import https from 'node:https';
import { createPrivateKey, createPublicKey, createSign, generateKeyPairSync, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const tlsDir = resolve(process.env.E2E_TLS_DIR ?? '.cache/e2e');
// Clés JWT persistantes : le backend met le JWKS en cache par URL, un
// redémarrage du mock avec de nouvelles clés invaliderait les jetons émis.
const jwtPrivPath = resolve(tlsDir, 'jwt-priv.pem');
const jwtPubPath = resolve(tlsDir, 'jwt-pub.pem');
let privateKey;
let publicKey;
if (existsSync(jwtPrivPath) && existsSync(jwtPubPath)) {
  privateKey = createPrivateKey(readFileSync(jwtPrivPath));
  publicKey = createPublicKey(readFileSync(jwtPubPath));
} else {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  privateKey = pair.privateKey;
  publicKey = pair.publicKey;
  writeFileSync(jwtPrivPath, pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  writeFileSync(jwtPubPath, pair.publicKey.export({ type: 'spki', format: 'pem' }));
}
const kid = 'local-e2e-key-1';
const users = new Map();
const refreshTokens = new Map();

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const signJwt = (payload) => {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = b64url(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = createSign('RSA-SHA256').update(data).sign(privateKey, 'base64url');
  return `${data}.${sig}`;
};
const issueTokens = (user) => {
  const accessToken = signJwt({
    sub: user.id, email: user.email, iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 24 * 3600,
  });
  const refreshToken = `rt_${randomUUID()}`;
  refreshTokens.set(refreshToken, user.email);
  return { access_token: accessToken, refresh_token: refreshToken, expires_in: 86400, email: user.email };
};

const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }] };

const routes = {
  'GET /v1/config': () => [200, { configured: true, email_actions_ready: true, signup_ready: true }],
  'POST /v1/signup': (body) => {
    const email = String(body?.email ?? '').toLowerCase();
    if (!email || String(body?.password ?? '').length < 5) return [400, { message: 'Signup invalide' }];
    if (!users.has(email)) {
      users.set(email, { id: randomUUID(), email, password: String(body.password), fullName: String(body?.data?.full_name ?? '') });
    }
    const user = users.get(email);
    if (user.password !== String(body.password)) return [400, { message: 'Identifiants invalides' }];
    return [200, { pending_email_confirmation: false, ...issueTokens(user) }];
  },
  'POST /v1/token': (body) => {
    const email = String(body?.email ?? '').toLowerCase();
    const user = users.get(email);
    if (!user || user.password !== String(body?.password ?? '')) return [401, { message: 'Identifiants invalides' }];
    return [200, issueTokens(user)];
  },
  'POST /v1/refresh': (body) => {
    const email = refreshTokens.get(String(body?.refresh_token ?? ''));
    const user = email ? users.get(email) : undefined;
    if (!user) return [401, { message: 'Refresh token invalide' }];
    return [200, issueTokens(user)];
  },
  'POST /v1/recover': () => [200, { message: 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.' }],
  'POST /v1/logout': () => [200, {}],
  'POST /v1/password': () => [200, {}],
  'GET /v1/user': (_body, auth) => {
    if (!auth) return [401, { message: 'Token requis' }];
    try {
      const [h, p, s] = auth.split('.');
      const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
      const ok = createSign('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, s, 'base64url');
      if (!ok || payload.exp * 1000 < Date.now()) return [401, { message: 'Token invalide' }];
      return [200, { id: payload.sub, email: payload.email, full_name: users.get(payload.email)?.fullName ?? '' }];
    } catch { return [401, { message: 'Token invalide' }]; }
  },
  'GET /jwks': () => [200, jwks],
};

const server = https.createServer(
  { key: readFileSync(resolve(tlsDir, 'key.pem')), cert: readFileSync(resolve(tlsDir, 'cert.pem')) },
  (req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const route = routes[`${req.method} ${req.url}`];
      const auth = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (!route) { res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Not found' })); return; }
      let body = {};
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { body = {}; }
      const [status, payload] = route(body, auth);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    });
  },
);
server.listen(9443, '127.0.0.1', () => console.log(`Mock Neon Auth HTTPS sur 127.0.0.1:9443 (certs: ${tlsDir})`));
