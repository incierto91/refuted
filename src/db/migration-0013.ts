export const MIGRATION_0013_SQL = `-- Global multi-provider authentication: email/password + Google + X + ORCID + GitHub.
ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN google_sub TEXT;
ALTER TABLE users ADD COLUMN x_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
  ON users(LOWER(email))
  WHERE email IS NOT NULL AND email != '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub
  ON users(google_sub)
  WHERE google_sub IS NOT NULL AND google_sub != '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_x_id
  ON users(x_id)
  WHERE x_id IS NOT NULL AND x_id != '';
`;
