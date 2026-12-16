# Phase 0 — Audit Mobile First

## 1. État actuel du frontend

Stack : React 19, Vite, Tailwind CSS v4, Framer Motion, Recharts, jspdf, lucide-react, vite-plugin-pwa.

Fichiers clés :
- `src/App.tsx` — routage et composition des vues
- `src/lib/api.ts` — client API (fetch vers Express, cache localStorage, gestion offline, refresh token)
- `src/lib/auth.ts` — stockage/authentification
- `src/server/store.ts`, `auth.ts`, `analytics.ts`, `planning.ts`, `smsGateway.ts` — logique métier côté serveur Express
- `tests/` — 17 tests (régression ERP, features auth)

PWA : `vite-plugin-pwa` configuré, manifest + service worker actifs. `OfflineIndicator.tsx` existe.

## 2. Directive Mobile First (INSTRUCTIONS.md)

Priorité : Smartphone → Tablette → Desktop. Conception à partir de 320 px de largeur.

### Navigation mobile
Barre de navigation inférieure : Accueil, Lavages, Nouvelle commande, Caisse, Menu. Bouton Nouvelle commande immédiatement accessible. Menus adaptés aux permissions.

### Dashboard mobile
Cartes KPI compactes : CA du jour, lavages en cours, commandes en attente, encaissements, caisse active, activité laveurs, alertes importantes.

### Réception mobile
Parcours progressif : 1. Client → 2. Véhicule → 3. Prestations → 4. Équipe → 5. Confirmation.

### Planning mobile
Interface intuitive : employés disponibles/affectés, missions, heures de début, durées estimées, progression, retards.

### Caisse mobile
Boutons tactiles : montant à encaisser, montant reçu, monnaie à rendre, historique, billetage de clôture, impression de reçu.

### SuperAdmin mobile
Tableaux transformés en cartes, filtres adaptés, actions administratives accessibles depuis smartphone.

### Design
- Mode sombre activé par défaut, thème clair facultatif
- Framer Motion, transitions maîtrisées, skeleton loaders, feedback tactile
- Animations réduites si préférences système
- Zones tactiles ≥ 44 px CSS, safe areas iOS

### PWA
Application installable. Mode hors-ligne ne doit jamais produire de faux encaissement. Mutations financières nécessitent validation réelle du backend.

## 3. Écart actuel vs cible

| Élément | Actuel | Cible |
|---------|--------|-------|
| Breakpoints | Non documentés | 320, 360, 390, 430, 768, 1024, 1440 px |
| Navigation | Non vérifiée | Barre inférieure mobile (Accueil, Lavages, Nouvelle commande, Caisse, Menu) |
| Dashboard | Calculé côté client | KPI compacts mobile, calculs côté backend Go |
| Réception | Non spécifié | Parcours progressif 5 étapes |
| Planning | Existe (weekly shifts) | Interface mobile intuitive |
| Caisse | Existe (cash sessions) | Boutons tactiles, comptage billetage, impression reçu |
| PWA | Manifest + SW actifs | Installable, blocage écritures financières hors-ligne |
| Thème | Non spécifié | Mode sombre par défaut, zones tactiles 44 px, safe areas iOS |
| Tests responsive | Non spécifiés | Tests aux largeurs cibles, pas de débordement horizontal |

## 4. Contraintes techniques

- Le mode hors-ligne ne doit jamais produire de faux encaissement (déjà partiellement géré par `requireOnline: true` dans `src/lib/api.ts`).
- Les mutations financières nécessitent une validation réelle du backend (API Go).
- L'offline queue existe (`enqueueOfflineCashPayment`, `listOfflineCashQueue`, `removeOfflineQueueItem`) avec blocage des doublons par `ticketId`/`idempotencyKey`.

## 5. Plan d'implémentation (Phase 11)

1. Refactor du design system : mobile-first à partir de 320 px, mode sombre par défaut.
2. Barre de navigation inférieure mobile avec les 5 destinations.
3. Dashboard mobile avec cartes KPI compactes (données depuis API Go).
4. Parcours réception mobile (5 étapes progressives).
5. Planning mobile intuitif.
6. Caisse mobile avec boutons tactiles et impression reçu.
7. SuperAdmin mobile (cartes, filtres, actions).
8. PWA : installable, blocage strict écritures financières hors-ligne.
9. Tests responsive aux 7 largeurs cibles (320–1440 px).