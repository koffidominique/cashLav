-- Access tokens are stateless JWTs without a jti; logout needs to stop the
-- current token from being accepted until it would expire anyway.
CREATE TABLE IF NOT EXISTS revoked_access_tokens (
  token_hash TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS revoked_access_tokens_expires_at_idx
  ON revoked_access_tokens (expires_at);