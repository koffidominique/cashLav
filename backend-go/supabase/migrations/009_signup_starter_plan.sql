-- Migration 009: forfait technique STARTER requis par l'auto-inscription.
-- Offre de base sans frais, limitée à une station et un utilisateur; les options
-- avancées restent désactivées. Réviser la politique commerciale avant production.
INSERT INTO subscription_plans(code, name, monthly_price_fcfa, entitlements)
VALUES (
  'STARTER',
  'Découverte',
  0,
  '{
    "maxStations": 1,
    "maxUsers": 1,
    "allowCrossStationAnalytics": false,
    "allowInventoryModule": false,
    "allowLoyaltyCRM": false,
    "allowCompensatingRefunds": false
  }'::jsonb
)
ON CONFLICT (code) DO NOTHING;
