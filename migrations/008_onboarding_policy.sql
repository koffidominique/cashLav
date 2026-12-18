-- Requires 001 and 007. An operator must configure an existing plan and period;
-- no commercial entitlement or subscription duration is guessed at signup.
CREATE TABLE IF NOT EXISTS onboarding_policy (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  plan_code VARCHAR(50) NOT NULL REFERENCES subscription_plans(code),
  subscription_status TEXT NOT NULL CHECK (subscription_status IN ('TRIAL', 'ACTIVE')),
  duration_days INTEGER NOT NULL CHECK (duration_days BETWEEN 1 AND 3660)
);
