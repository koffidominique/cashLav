-- Marque blanche WashPilot : le propriétaire peut personnaliser le nom et le
-- logo de l'application affichés pour son entreprise (onglet Paramètres).
-- Chaînes vides/NULL = marque standard WashPilot.
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS app_name text;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS app_logo text;
