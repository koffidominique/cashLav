# Guide pouvoir d'achat — Côte d'Ivoire (XOF / FCFA)

Ce guide détaille l'adaptation des plans d'abonnement et des moyens de paiement au contexte économique ivoirien.

---

## Devise

Tous les montants sont exprimés en **Francs CFA (XOF / FCFA)**, stockés et calculés en **entiers stricts** (aucun flottant). Aucun centime n'est utilisé.

---

## Plans et prix (FCFA)

| Plan | Prix mensuel | Prix annuel (économie) | Cible |
|------|-------------|------------------------|-------|
| STARTER | 8 000 FCFA | 96 000 FCFA | Station indépendante débutante |
| PRO | 18 000 FCFA | 216 000 FCFA | Station établie, forte fréquentation |
| ENTERPRISE | 35 000 FCFA | 420 000 FCFA | Réseau multi-sites |

---

## Moyens de paiement en Côte d'Ivoire

| Méthode | Opérateurs | Détails |
|---------|-----------|---------|
| `CASH` | Espèces physiques | Paiement en espèces au comptoir de la station |
| `MOBILE_MONEY` | Orange Money, MTN MoMo, Moov Money | Portefeuille mobile, paiement par USSD ou application |
| `BANK_TRANSFER` | Virement bancaire | Virement entre comptes bancaires (BCEAO, banques commerciales) |

Le Mobile Money est le moyen de paiement dominant en Côte d'Ivoire pour les transactions courantes.

---

## Pouvoir d'achat et segmentation

### STARTER — 8 000 FCFA/mois
- Accessible aux petites stations indépendantes (1 baies, 1 à 5 laveurs)
- Prix comparable à un plein de carburant pour un petit utilitaire
- Période d'essai : 14 jours

### PRO — 18 000 FCFA/mois
- Pour les stations établies avec plusieurs baies (jusqu'à 3 stations, 15 laveurs)
- Inclut analytics inter-stations, rapports avancés, export CSV
- Prix raisonnable pour un volume de lavages régulier à Abidjan (Cocody, Marcory, Plateau, Yopougui, Koumassi)

### ENTERPRISE — 35 000 FCFA/mois
- Pour les réseaux multi-sites (jusqu'à 10 stations, 50 laveurs)
- Inclut CRM fidélité, planning avancé, support prioritaire, analytics avancées
- Adapté aux groupes de stations opérant dans plusieurs villes (Abidjan, Bouaké, etc.)

---

## Période d'essai

Tous les plans incluent une période d'essai gratuite :
- STARTER : 14 jours
- PRO : 14 jours
- ENTERPRISE : 30 jours

Pendant l'essai, toutes les fonctionnalités du plan sont accessibles sans paiement.

---

## Facturation et paiement manuel

Si un paiement est effectué hors ligne (espèces, chèque, virement), le SuperAdmin enregistre le paiement manuel :

```http
POST /api/v1/subscriptions/tenants/:tenantId/payment
```

Corps :

```json
{
  "amountFCFA": 18000,
  "paymentMethod": "MOBILE_MONEY",
  "paymentReference": "OM123456789",
  "recordedBy": "<uuid-du-superadmin>"
}
```

La référence de paiement (numéro de transaction Mobile Money, référence de virement) doit être conservée pour le rapprochement comptable.

---

## Exemples de coûts opérationnels (référence CI)

Pour aider à la tarification :

| Poste | Coût approximatif (FCFA) |
|-------|-------------------------|
| Laveur (journalier) | 3 000 – 5 000 |
| Eau (par m³) | 500 – 800 |
| Électricité (kWh) | 100 – 150 |
| Produits de lavage (bidon 5L) | 5 000 – 10 000 |

Le plan STARTER (8 000 FCFA/mois) représente environ 2 à 3 journées de salaire d'un laveur, ce qui le rend abordable pour une petite structure.

---

## Exemples curl (contexte CI)

```bash
TOKEN="<jwt>"

# Créer un abonnement STARTER payé en Mobile Money (Orange Money CI)
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"<uuid>","requestedPlanCode":"STARTER","requestType":"NEW","amountFCFA":8000,"paymentMethod":"MOBILE_MONEY","paymentReference":"OM225123456789"}' \
  http://localhost:8080/api/v1/subscriptions/request | jq

# Enregistrer un paiement en espèces reçu au comptoir
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"amountFCFA":18000,"paymentMethod":"CASH","paymentReference":"RECU-2026-001","recordedBy":"<uuid>"}' \
  http://localhost:8080/api/v1/subscriptions/tenants/<tenant-id>/payment | jq
```
