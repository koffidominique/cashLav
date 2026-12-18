-- Migration 009: cancellation reason for the complete ticket journey.
-- Additive only: one nullable column, no existing row or column is touched.
-- Audit first (`npm run db:verify` is read-only), apply through the documented
-- migration procedure; never applied automatically to a production database.
ALTER TABLE wash_tickets ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
