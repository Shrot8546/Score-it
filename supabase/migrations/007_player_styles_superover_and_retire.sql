-- ============================================================================
-- ScoreIt 007 — Player Roles/Styles, Super Over & Mid-Match Batter Changes
-- ============================================================================

-- 1. Player cricket role, bowling arm/action, and wicketkeeper flag
ALTER TABLE players
  ADD COLUMN IF NOT EXISTS player_role TEXT NOT NULL DEFAULT 'batter'
    CHECK (player_role IN ('batter', 'bowler', 'all_rounder')),
  ADD COLUMN IF NOT EXISTS bowling_arm TEXT
    CHECK (bowling_arm IS NULL OR bowling_arm IN ('right_arm', 'left_arm')),
  ADD COLUMN IF NOT EXISTS bowling_action TEXT,
  ADD COLUMN IF NOT EXISTS is_wicketkeeper BOOLEAN NOT NULL DEFAULT FALSE;

-- 2. Super Over config on matches
ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS super_over_config JSONB;

-- 3. Support Super Over innings (innings_number >= 1) and batter swap history
ALTER TABLE innings
  DROP CONSTRAINT IF EXISTS innings_innings_number_check;

ALTER TABLE innings
  ADD CONSTRAINT innings_innings_number_check CHECK (innings_number >= 1);

ALTER TABLE innings
  ADD COLUMN IF NOT EXISTS is_super_over BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS super_over_overs INTEGER,
  ADD COLUMN IF NOT EXISTS super_over_max_wickets INTEGER,
  ADD COLUMN IF NOT EXISTS allowed_batter_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS batter_changes JSONB NOT NULL DEFAULT '[]'::jsonb;
