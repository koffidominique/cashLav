-- ============================================================================
-- Baseline — données de référence (seed)
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
--
-- Seule table de référence avec des données au moment de l'extraction :
-- subscription_plans (2 lignes : PRO et STARTER). Toutes les autres tables
-- étaient vides (données métier exclues des migrations).
-- ============================================================================

INSERT INTO public.subscription_plans (code, name, monthly_price_fcfa, entitlements, description, updated_at)
VALUES
  (
    'PRO',
    'Croissance',
    20000,
    '{
      "teams": "advanced",
      "reports": "advanced",
      "support": "priority",
      "expenses": "advanced",
      "planning": "advanced",
      "exportCSV": true,
      "exportPDF": true,
      "inventory": "advanced",
      "maxOrders": null,
      "maxOwners": 1,
      "maxClients": null,
      "maxWashers": 20,
      "maxManagers": 5,
      "maxStations": 3,
      "maxVehicles": null,
      "cashComplete": true,
      "loyaltyClients": true,
      "cashHistoryDays": null,
      "analyticsAdvanced": true,
      "dashboardRealtime": true,
      "washHistoryMonths": null,
      "commissionsAdvanced": true,
      "performanceAnalysis": true,
      "servicesConfigurable": true,
      "crossStationComparison": true,
      "vehicleCategoriesConfigurable": true
    }'::jsonb,
    'Stations établies à forte fréquentation. Jusqu''à trois stations, cinq gérants, vingt laveurs.',
    now()
  ),
  (
    'STARTER',
    'Découverte',
    10000,
    '{
      "teams": "basic",
      "reports": "essential",
      "support": "standard",
      "expenses": true,
      "planning": "essential",
      "exportCSV": false,
      "exportPDF": true,
      "inventory": "essential",
      "maxOrders": null,
      "maxOwners": 1,
      "maxClients": null,
      "maxWashers": 5,
      "maxManagers": 1,
      "maxStations": 1,
      "maxVehicles": null,
      "cashComplete": true,
      "loyaltyClients": false,
      "cashHistoryDays": 90,
      "analyticsAdvanced": false,
      "dashboardRealtime": true,
      "washHistoryMonths": 12,
      "commissionsAdvanced": false,
      "performanceAnalysis": false,
      "servicesConfigurable": true,
      "crossStationComparison": false,
      "vehicleCategoriesConfigurable": true
    }'::jsonb,
    'Petites stations indépendantes. Une station, un gérant, cinq laveurs.',
    now()
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  monthly_price_fcfa = EXCLUDED.monthly_price_fcfa,
  entitlements = EXCLUDED.entitlements,
  description = EXCLUDED.description,
  updated_at = now();
