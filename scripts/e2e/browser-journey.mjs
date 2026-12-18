#!/usr/bin/env node
/**
 * Parcours complet navigateur (Playwright + Chromium embarqué) contre le socle local.
 *
 * Prérequis :
 *   1. PostgreSQL local migré (backend : npm run db:prepare-test)
 *   2. bash scripts/e2e/make-tls-certs.sh && node scripts/e2e/mock-neon-auth.mjs
 *   3. node scripts/e2e/seed-policy.mjs  (politique STARTER + entitlements)
 *   4. API Fastify (DATABASE_URL, NEON_AUTH_* vers le mock, TICKETS_WRITES_ENABLED=true,
 *      NODE_TLS_REJECT_UNAUTHORIZED=0) et Vite dev port 3000 (API_PROXY_TARGET=:8080)
 *   5. npm install --no-save playwright-core @sparticuz/chromium puis extraire les libs :
 *      node -e "const{brotliDecompressSync}=require('zlib');const{writeFileSync}=require('fs');
 *      writeFileSync('/tmp/al2023.tar',brotliDecompressSync(require('fs').readFileSync(
 *      'node_modules/@sparticuz/chromium/bin/al2023.tar.br')))" && tar -xf /tmp/al2023.tar -C /tmp
 *
 * Couvre : inscription → onboarding → workspace → seed opérateur → config SMS + test →
 * caisse → commande avec option tarifée/baie/laveur → transitions SMS → encaissement →
 * file d’attente → annulation → CRM → assertions base (journey-db.mjs).
 */
import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
import { q, ensurePolicy, seedOperator, assertJourneyDatabase } from './journey-db.mjs';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const EMAIL = `e2e-${Date.now()}@servlavauto.ci`;
const PASSWORD = 'secret123';
const PHONE = '+2250708091011';
const results = [];
let page;

const step = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name} — ${error instanceof Error ? error.message.slice(0, 300) : error}`);
    if (page) {
      try {
        const { writeFileSync } = await import('node:fs');
        writeFileSync(`/tmp/journey-fail-${results.length}.html`, await page.content());
      } catch { /* best effort */ }
    }
    throw error;
  }
};

const run = async () => {
  await ensurePolicy();

  const browser = await pw.launch({
    executablePath: await chromium.executablePath(),
    args: chromium.args,
    headless: true,
    env: { ...process.env, LD_LIBRARY_PATH: '/tmp/lib' },
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  try {
    await step('ouvrir /inscription', async () => {
      await page.goto(`${BASE}/inscription`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.getByLabel('Adresse e-mail').waitFor({ timeout: 15000 });
    });
    await step('soumettre le formulaire d’inscription', async () => {
      await page.getByLabel('Nom complet').fill('Awa Traoré');
      await page.getByLabel('Adresse e-mail').fill(EMAIL);
      await page.locator('input[type="password"]').nth(0).fill(PASSWORD);
      await page.locator('input[type="password"]').nth(1).fill(PASSWORD);
      await page.getByRole('button', { name: 'Créer mon compte' }).click();
      await page.getByText('Créons votre espace').waitFor({ timeout: 20000 });
    });
    await step('onboarding étape 1 (entreprise)', async () => {
      await page.locator('input[placeholder="Ex. Ivoire Auto Wash"]').fill('E2E Lavage CI');
      await page.getByRole('button', { name: 'Continuer', exact: true }).click();
      await page.locator('input[placeholder="Ex. Cocody Centre"]').waitFor();
    });
    await step('onboarding étape 2 (station)', async () => {
      await page.locator('input[placeholder="Ex. Cocody Centre"]').fill('Station E2E');
      await page.locator('input[placeholder="Ex. Cocody"]').fill('Cocody');
      await page.getByRole('button', { name: 'Continuer', exact: true }).click();
      await page.getByRole('button', { name: 'Créer mon espace' }).waitFor();
    });
    await step('onboarding étape 3 → workspace', async () => {
      await page.getByRole('button', { name: 'Créer mon espace' }).click();
      await page.getByRole('button', { name: 'Nouveau lavage' }).waitFor({ timeout: 30000 });
    });
    await step('seed opérateur (packages/baie/laveur/option/stocks)', async () => {
      const tenant = await q(`SELECT id FROM tenants WHERE owner_email = $1`, [EMAIL]);
      if (!tenant.rows.length) throw new Error('tenant introuvable après onboarding');
      const station = await q(`SELECT id FROM stations WHERE tenant_id = $1 LIMIT 1`, [tenant.rows[0].id]);
      await seedOperator(tenant.rows[0].id, station.rows[0].id);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Nouveau lavage' }).waitFor({ timeout: 30000 });
    });
    await step('activer la passerelle SMS (Paramètres)', async () => {
      await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
      await page.getByRole('button', { name: 'Passerelle SMS CI' }).click();
      await page.getByText('Envoi auto en pause').click();
      await page.getByRole('button', { name: 'Enregistrer passerelle SMS' }).click();
      await page.getByText('configurée et enregistrée').waitFor({ timeout: 15000 });
    });
    await step('envoi SMS de test simulé', async () => {
      await page.locator('label:has-text("Numéro mobile Côte") + input').fill(PHONE);
      await page.locator('label:has-text("Nom destinataire test") + input').fill('Client Test');
      await page.getByRole('button', { name: 'Simuler un envoi SMS test' }).click();
      await page.getByText('SMS simulé livré').waitFor({ timeout: 15000 });
    });
    await step('ouvrir la caisse', async () => {
      await page.getByRole('button', { name: 'Caisse & Grand livre' }).click();
      await page.getByLabel('Fond de caisse initial en FCFA').fill('10000');
      await page.getByRole('button', { name: 'Ouvrir la caisse' }).click();
      await page.getByText(/Caisse espèces ·/).waitFor({ timeout: 15000 });
    });
    await step('créer une commande (option + baie + laveur)', async () => {
      await page.getByRole('button', { name: 'Nouveau lavage' }).click();
      await page.getByText('Nouvelle commande ·').waitFor({ timeout: 15000 });
      await page.getByPlaceholder('Ex: AA-482-CI').fill('E2E-001-CI');
      await page.getByPlaceholder('Ex: Toyota RAV4').fill('Toyota RAV4');
      await page.getByPlaceholder('Ex: M. Konan').fill('Konan E2E');
      await page.locator('label:has-text("Téléphone (+225)") + input').fill(PHONE);
      await page.getByRole('button', { name: /Cire de protection/ }).click();
      await page.getByRole('button', { name: /Basique/ }).click();
      await page.locator('label:has-text("Affectation baie") + select').selectOption({ index: 1 });
      await page.locator('label:has-text("Laveur de la station") + select').selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Démarrer le lavage' }).click();
      await page.getByText('Nouvelle commande ·').waitFor({ state: 'detached', timeout: 20000 });
    });
    await step('transitions EN_LAVAGE → FINITION (SMS auto)', async () => {
      await page.getByRole('button', { name: 'Baies & File' }).click();
      await page.getByRole('button', { name: 'Passer en finition' }).waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: 'Passer en finition' }).click();
      await page.getByText('SMS simulé envoyé').waitFor({ timeout: 15000 });
    });
    await step('transition FINITION → PRÊT (libère SMS dédup)', async () => {
      await page.getByRole('button', { name: 'Terminer → Caisse' }).click();
      await page.getByRole('button', { name: 'Encaisser', exact: true }).waitFor({ timeout: 15000 });
    });
    await step('encaisser le ticket (Compte exact)', async () => {
      await page.getByRole('button', { name: 'Encaisser', exact: true }).click();
      await page.getByText('Espèces reçues du client (FCFA)').waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: 'Compte exact' }).click();
      await page.getByRole('button', { name: 'Confirmer encaissement espèces' }).click();
      await page.getByRole('button', { name: 'Confirmer encaissement espèces' }).waitFor({ state: 'detached', timeout: 20000 });
      await page.getByRole('button', { name: 'Terminer', exact: true }).click();
      await page.getByText('Reçu espèces validé').waitFor({ state: 'detached', timeout: 15000 });
    });
    await step('créer une commande en file d’attente', async () => {
      await page.getByRole('button', { name: 'Nouveau lavage' }).click();
      await page.getByText('Nouvelle commande ·').waitFor({ timeout: 15000 });
      await page.getByPlaceholder('Ex: AA-482-CI').fill('E2E-002-CI');
      await page.getByPlaceholder('Ex: M. Konan').fill('Client File');
      // Baie libre disponible par défaut : on force la file (et détache le laveur).
      await page.locator('label:has-text("Affectation baie") + select').selectOption({ index: 0 });
      await page.locator('label:has-text("Laveur de la station") + select').selectOption({ index: 0 });
      await page.getByRole('button', { name: 'Ajouter à la file' }).click();
      await page.getByText('Nouvelle commande ·').waitFor({ state: 'detached', timeout: 20000 });
    });
    await step('annuler le ticket en file', async () => {
      await page.getByRole('button', { name: 'Baies & File' }).click();
      await page.getByText('E2E-002-CI').first().waitFor({ timeout: 15000 });
      await page.getByRole('button', { name: 'Annuler le ticket en attente' }).click();
      await page.getByText('E2E-002-CI').first().waitFor({ state: 'detached', timeout: 15000 });
    });
    await step('vérifier la fiche CRM (Clients & Tarifs)', async () => {
      await page.getByRole('button', { name: 'Clients & Tarifs' }).click();
      await page.getByText('Konan E2E').first().waitFor({ timeout: 15000 });
    });
    await step('assertions base : paiement, options, annulation, SMS, CRM', () => assertJourneyDatabase(EMAIL));

    if (pageErrors.length) {
      console.log(`  ! ${pageErrors.length} erreur(s) JS page :`);
      for (const e of pageErrors.slice(0, 5)) console.log(`    - ${e.slice(0, 200)}`);
    }
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\nParcours navigateur : ${results.length - failed.length}/${results.length} étapes OK`);
  process.exit(failed.length ? 1 : 0);
};

run().catch((error) => {
  console.error('Parcours en échec :', error instanceof Error ? error.message : error);
  process.exit(1);
});
