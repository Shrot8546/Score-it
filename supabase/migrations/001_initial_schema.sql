-- ============================================================================
-- Colony Cricket Scorer — Initial Normalized PostgreSQL Schema
-- ============================================================================
-- Delivery-level records are the single source of truth.
-- Guest player identities are kept separate from permanent registered players
-- until explicitly linked by an administrator.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Sequence for human-friendly Unique Player IDs (PLY-0001) & Guest IDs (GST-0001)
CREATE SEQUENCE IF NOT EXISTS player_uid_seq START WITH 1001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS guest_uid_seq START WITH 101 INCREMENT BY 1;

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. profiles (Authenticated app accounts linked to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  phone TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('admin', 'scorer', 'player')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone);
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user_id ON profiles(auth_user_id);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. players (Permanent registered players with unique Player UID)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_uid TEXT UNIQUE NOT NULL DEFAULT ('PLY-' || nextval('player_uid_seq')::TEXT),
  profile_id UUID UNIQUE REFERENCES profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  email TEXT,
  avatar_url TEXT,
  batting_style TEXT DEFAULT 'right_hand' CHECK (batting_style IN ('right_hand', 'left_hand')),
  bowling_style TEXT DEFAULT 'right_arm_medium',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_players_uid ON players(player_uid);
CREATE INDEX IF NOT EXISTS idx_players_phone ON players(phone);
CREATE INDEX IF NOT EXISTS idx_players_name ON players(full_name);

CREATE TRIGGER trg_players_updated_at
  BEFORE UPDATE ON players
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. matches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_name TEXT,
  format TEXT NOT NULL DEFAULT 'T10' CHECK (format IN ('T10', 'T12', 'T15', 'T20', 'CUSTOM')),
  overs_per_innings INTEGER NOT NULL CHECK (overs_per_innings > 0 AND overs_per_innings <= 50),
  players_per_team INTEGER NOT NULL CHECK (players_per_team >= 2 AND players_per_team <= 15),
  total_innings INTEGER NOT NULL DEFAULT 2 CHECK (total_innings IN (1, 2)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'attendance', 'teams', 'toss', 'rules', 'live', 'completed', 'abandoned')
  ),
  toss_winner_team_id UUID,
  toss_decision TEXT CHECK (toss_decision IN ('bat', 'bowl')),
  current_innings_number INTEGER NOT NULL DEFAULT 1,
  created_by_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
CREATE INDEX IF NOT EXISTS idx_matches_created_at ON matches(created_at DESC);

CREATE TRIGGER trg_matches_updated_at
  BEFORE UPDATE ON matches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. guest_players (Temporary guest identities separate from permanent players)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS guest_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_uid TEXT UNIQUE NOT NULL DEFAULT ('GST-' || nextval('guest_uid_seq')::TEXT),
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  created_for_match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
  linked_player_id UUID REFERENCES players(id) ON DELETE SET NULL,
  linked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guest_players_match ON guest_players(created_for_match_id);
CREATE INDEX IF NOT EXISTS idx_guest_players_linked ON guest_players(linked_player_id);
CREATE INDEX IF NOT EXISTS idx_guest_players_phone ON guest_players(phone);

CREATE TRIGGER trg_guest_players_updated_at
  BEFORE UPDATE ON guest_players
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. match_rules (Independent per-match rule configuration)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS match_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID UNIQUE NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  -- A. No-ball rules
  no_ball_penalty_runs INTEGER NOT NULL DEFAULT 1 CHECK (no_ball_penalty_runs >= 0),
  no_ball_batter_can_score_off_bat BOOLEAN NOT NULL DEFAULT TRUE,
  no_ball_additional_running_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  no_ball_batter_runs_count_in_stats BOOLEAN NOT NULL DEFAULT TRUE,
  no_ball_free_hit_awarded BOOLEAN NOT NULL DEFAULT TRUE,
  no_ball_counts_as_legal BOOLEAN NOT NULL DEFAULT FALSE,
  -- B. Wide rules
  wide_rule_mode TEXT NOT NULL DEFAULT 'fixed_1' CHECK (
    wide_rule_mode IN ('fixed_1', 'fixed_custom', 'every_2_consecutive_1', 'custom_sequence')
  ),
  wide_custom_penalty_runs INTEGER NOT NULL DEFAULT 1 CHECK (wide_custom_penalty_runs >= 0),
  wide_consecutive_sequence JSONB NOT NULL DEFAULT '[1]'::JSONB,
  wide_sequence_overflow TEXT NOT NULL DEFAULT 'repeat' CHECK (wide_sequence_overflow IN ('repeat', 'continue_last')),
  wide_batters_can_run_additional BOOLEAN NOT NULL DEFAULT TRUE,
  wide_additional_runs_added_to_team BOOLEAN NOT NULL DEFAULT TRUE,
  wide_additional_runs_count_as_batter_runs BOOLEAN NOT NULL DEFAULT FALSE,
  wide_counts_as_legal BOOLEAN NOT NULL DEFAULT FALSE,
  -- C. Other rules
  byes_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  leg_byes_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  run_out_rule TEXT NOT NULL DEFAULT 'standard',
  retired_hurt_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  retired_out_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  max_wickets INTEGER NOT NULL DEFAULT 10 CHECK (max_wickets >= 1),
  max_overs INTEGER NOT NULL DEFAULT 10 CHECK (max_overs >= 1),
  max_overs_per_bowler INTEGER,
  free_hit_carries_over_on_extras BOOLEAN NOT NULL DEFAULT TRUE,
  overthrow_runs_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  penalty_runs_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  last_man_batting BOOLEAN NOT NULL DEFAULT FALSE,
  one_tip_one_hand_catch BOOLEAN NOT NULL DEFAULT FALSE,
  custom_rules JSONB NOT NULL DEFAULT '[]'::JSONB,
  rules_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_match_rules_updated_at
  BEFORE UPDATE ON match_rules
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. match_attendance (Available registered + guest players for a match)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS match_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE RESTRICT,
  guest_player_id UUID REFERENCES guest_players(id) ON DELETE RESTRICT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_attendance_exactly_one_identity CHECK (
    (player_id IS NOT NULL AND guest_player_id IS NULL)
    OR (player_id IS NULL AND guest_player_id IS NOT NULL)
  ),
  CONSTRAINT uq_match_attendance_player UNIQUE (match_id, player_id),
  CONSTRAINT uq_match_attendance_guest UNIQUE (match_id, guest_player_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_match ON match_attendance(match_id);

CREATE TRIGGER trg_match_attendance_updated_at
  BEFORE UPDATE ON match_attendance
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. teams
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('A', 'B')),
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  captain_team_player_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_teams_match_side UNIQUE (match_id, side)
);

CREATE INDEX IF NOT EXISTS idx_teams_match ON teams(match_id);

CREATE TRIGGER trg_teams_updated_at
  BEFORE UPDATE ON teams
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. team_players (Match-specific roster assignment for registered & guest)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS team_players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  attendance_id UUID NOT NULL REFERENCES match_attendance(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE RESTRICT,
  guest_player_id UUID REFERENCES guest_players(id) ON DELETE RESTRICT,
  display_name TEXT NOT NULL,
  is_captain BOOLEAN NOT NULL DEFAULT FALSE,
  batting_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_team_player_identity CHECK (
    (player_id IS NOT NULL AND guest_player_id IS NULL)
    OR (player_id IS NULL AND guest_player_id IS NOT NULL)
  ),
  CONSTRAINT uq_team_player_attendance UNIQUE (match_id, attendance_id)
);

CREATE INDEX IF NOT EXISTS idx_team_players_match ON team_players(match_id);
CREATE INDEX IF NOT EXISTS idx_team_players_team ON team_players(team_id);
CREATE INDEX IF NOT EXISTS idx_team_players_player ON team_players(player_id);
CREATE INDEX IF NOT EXISTS idx_team_players_guest ON team_players(guest_player_id);

-- Add deferred FKs on matches.toss_winner_team_id & teams.captain_team_player_id
ALTER TABLE matches
  ADD CONSTRAINT fk_matches_toss_winner_team
  FOREIGN KEY (toss_winner_team_id) REFERENCES teams(id) ON DELETE SET NULL;

ALTER TABLE teams
  ADD CONSTRAINT fk_teams_captain_team_player
  FOREIGN KEY (captain_team_player_id) REFERENCES team_players(id) ON DELETE SET NULL;

CREATE TRIGGER trg_team_players_updated_at
  BEFORE UPDATE ON team_players
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. innings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS innings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL CHECK (innings_number IN (1, 2)),
  batting_team_id UUID NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  bowling_team_id UUID NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  target_runs INTEGER,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed')),
  total_runs INTEGER NOT NULL DEFAULT 0,
  total_wickets INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  extras_total INTEGER NOT NULL DEFAULT 0,
  opening_striker_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  opening_non_striker_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  opening_bowler_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  current_striker_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  current_non_striker_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  current_bowler_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  free_hit_active BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_wides INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_innings_match_number UNIQUE (match_id, innings_number)
);

CREATE INDEX IF NOT EXISTS idx_innings_match ON innings(match_id);

CREATE TRIGGER trg_innings_updated_at
  BEFORE UPDATE ON innings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. deliveries (Source of truth for all ball-by-ball statistics)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_id UUID NOT NULL REFERENCES innings(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  over_number INTEGER NOT NULL CHECK (over_number >= 0),
  ball_number INTEGER NOT NULL CHECK (ball_number >= 0),
  striker_id UUID NOT NULL REFERENCES team_players(id) ON DELETE RESTRICT,
  non_striker_id UUID REFERENCES team_players(id) ON DELETE RESTRICT,
  bowler_id UUID NOT NULL REFERENCES team_players(id) ON DELETE RESTRICT,
  batter_runs INTEGER NOT NULL DEFAULT 0 CHECK (batter_runs >= 0),
  extras INTEGER NOT NULL DEFAULT 0 CHECK (extras >= 0),
  extra_type TEXT CHECK (extra_type IN ('wide', 'no_ball', 'bye', 'leg_bye', 'penalty')),
  penalty_runs INTEGER NOT NULL DEFAULT 0 CHECK (penalty_runs >= 0),
  running_runs INTEGER NOT NULL DEFAULT 0 CHECK (running_runs >= 0),
  total_runs INTEGER NOT NULL DEFAULT 0 CHECK (total_runs >= 0),
  is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
  dismissal_type TEXT CHECK (
    dismissal_type IN (
      'bowled', 'caught', 'caught_and_bowled', 'run_out', 'stumped',
      'lbw', 'hit_wicket', 'retired_out', 'retired_hurt', 'one_tip_one_hand', 'other'
    )
  ),
  shot_direction TEXT CHECK (
    shot_direction IN (
      'straight', 'long_on', 'long_off', 'midwicket', 'square_leg',
      'fine_leg', 'third_man', 'point', 'cover', 'extra_cover', 'skip'
    )
  ),
  is_legal_delivery BOOLEAN NOT NULL DEFAULT TRUE,
  is_free_hit BOOLEAN NOT NULL DEFAULT FALSE,
  consecutive_wide_seq INTEGER NOT NULL DEFAULT 0,
  is_boundary_four BOOLEAN NOT NULL DEFAULT FALSE,
  is_boundary_six BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  client_mutation_id TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_deliveries_innings_seq UNIQUE (innings_id, sequence_number),
  CONSTRAINT uq_deliveries_client_mutation UNIQUE (innings_id, client_mutation_id)
);

CREATE INDEX IF NOT EXISTS idx_deliveries_innings ON deliveries(innings_id, sequence_number);
CREATE INDEX IF NOT EXISTS idx_deliveries_match ON deliveries(match_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_striker ON deliveries(striker_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_bowler ON deliveries(bowler_id);

CREATE TRIGGER trg_deliveries_updated_at
  BEFORE UPDATE ON deliveries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 11. wickets
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_id UUID NOT NULL REFERENCES innings(id) ON DELETE CASCADE,
  delivery_id UUID UNIQUE NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  dismissed_team_player_id UUID NOT NULL REFERENCES team_players(id) ON DELETE RESTRICT,
  bowler_team_player_id UUID REFERENCES team_players(id) ON DELETE RESTRICT,
  fielder_team_player_id UUID REFERENCES team_players(id) ON DELETE RESTRICT,
  new_batter_team_player_id UUID REFERENCES team_players(id) ON DELETE RESTRICT,
  dismissal_type TEXT NOT NULL CHECK (
    dismissal_type IN (
      'bowled', 'caught', 'caught_and_bowled', 'run_out', 'stumped',
      'lbw', 'hit_wicket', 'retired_out', 'retired_hurt', 'one_tip_one_hand', 'other'
    )
  ),
  counts_as_team_wicket BOOLEAN NOT NULL DEFAULT TRUE,
  counts_for_bowler BOOLEAN NOT NULL DEFAULT TRUE,
  crossed_before_dismissal BOOLEAN NOT NULL DEFAULT FALSE,
  wicket_number INTEGER NOT NULL CHECK (wicket_number >= 1),
  team_score_at_fall INTEGER NOT NULL DEFAULT 0,
  overs_at_fall TEXT NOT NULL DEFAULT '0.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wickets_innings ON wickets(innings_id);
CREATE INDEX IF NOT EXISTS idx_wickets_dismissed ON wickets(dismissed_team_player_id);

CREATE TRIGGER trg_wickets_updated_at
  BEFORE UPDATE ON wickets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. match_results
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS match_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID UNIQUE NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  winner_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  loser_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  result_type TEXT NOT NULL CHECK (result_type IN ('won_by_runs', 'won_by_wickets', 'tied', 'no_result', 'abandoned')),
  margin INTEGER,
  result_summary TEXT NOT NULL,
  player_of_match_team_player_id UUID REFERENCES team_players(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_match_results_updated_at
  BEFORE UPDATE ON match_results
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
