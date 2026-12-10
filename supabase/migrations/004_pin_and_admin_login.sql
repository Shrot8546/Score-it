-- ============================================================================
-- ScoreIt 004 — 4-Digit PIN Sign-In & Admin Login Support
-- ============================================================================

ALTER TABLE profiles
  ALTER COLUMN phone DROP NOT NULL;

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS passcode_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_unique
  ON profiles(LOWER(username)) WHERE username IS NOT NULL;
