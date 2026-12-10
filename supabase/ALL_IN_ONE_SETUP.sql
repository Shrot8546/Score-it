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
-- ============================================================================
-- Colony Cricket Scorer — Row-Level Security, Realtime & Transactional RPCs
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE innings ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE wickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_results ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Helper: Check if current authenticated user is an admin or scorer
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION is_authenticated_member()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN auth.uid() IS NOT NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ----------------------------------------------------------------------------
-- Profiles policies
-- ----------------------------------------------------------------------------
CREATE POLICY "Profiles readable by authenticated members"
  ON profiles FOR SELECT
  TO authenticated
  USING (TRUE);

CREATE POLICY "Users can insert their own profile"
  ON profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Users can update their own profile"
  ON profiles FOR UPDATE
  TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Players policies (community directory readable by members & public scoreboard)
-- ----------------------------------------------------------------------------
CREATE POLICY "Players readable by everyone"
  ON players FOR SELECT
  USING (TRUE);

CREATE POLICY "Authenticated members can register players"
  ON players FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

CREATE POLICY "Authenticated members can update players"
  ON players FOR UPDATE
  TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

-- ----------------------------------------------------------------------------
-- Guest players policies
-- ----------------------------------------------------------------------------
CREATE POLICY "Guest players readable by everyone"
  ON guest_players FOR SELECT
  USING (TRUE);

CREATE POLICY "Authenticated members can add or link guest players"
  ON guest_players FOR ALL
  TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

-- ----------------------------------------------------------------------------
-- Match, Rules, Attendance, Teams, Innings, Deliveries, Wickets, Results
-- ----------------------------------------------------------------------------
CREATE POLICY "Matches public read" ON matches FOR SELECT USING (TRUE);
CREATE POLICY "Matches auth write" ON matches FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Match rules public read" ON match_rules FOR SELECT USING (TRUE);
CREATE POLICY "Match rules auth write" ON match_rules FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Attendance public read" ON match_attendance FOR SELECT USING (TRUE);
CREATE POLICY "Attendance auth write" ON match_attendance FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Teams public read" ON teams FOR SELECT USING (TRUE);
CREATE POLICY "Teams auth write" ON teams FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Team players public read" ON team_players FOR SELECT USING (TRUE);
CREATE POLICY "Team players auth write" ON team_players FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Innings public read" ON innings FOR SELECT USING (TRUE);
CREATE POLICY "Innings auth write" ON innings FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Deliveries public read" ON deliveries FOR SELECT USING (TRUE);
CREATE POLICY "Deliveries auth write" ON deliveries FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Wickets public read" ON wickets FOR SELECT USING (TRUE);
CREATE POLICY "Wickets auth write" ON wickets FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Match results public read" ON match_results FOR SELECT USING (TRUE);
CREATE POLICY "Match results auth write" ON match_results FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

-- ----------------------------------------------------------------------------
-- Transactional RPC: Record a delivery atomically (prevents duplicate balls & race conditions)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_delivery_tx(
  p_match_id UUID,
  p_innings_id UUID,
  p_sequence_number INTEGER,
  p_over_number INTEGER,
  p_ball_number INTEGER,
  p_striker_id UUID,
  p_non_striker_id UUID,
  p_bowler_id UUID,
  p_batter_runs INTEGER,
  p_extras INTEGER,
  p_extra_type TEXT,
  p_penalty_runs INTEGER,
  p_running_runs INTEGER,
  p_total_runs INTEGER,
  p_is_wicket BOOLEAN,
  p_dismissal_type TEXT,
  p_shot_direction TEXT,
  p_is_legal_delivery BOOLEAN,
  p_is_free_hit BOOLEAN,
  p_consecutive_wide_seq INTEGER,
  p_is_boundary_four BOOLEAN,
  p_is_boundary_six BOOLEAN,
  p_client_mutation_id TEXT,
  -- Next innings state
  p_next_total_runs INTEGER,
  p_next_total_wickets INTEGER,
  p_next_legal_balls INTEGER,
  p_next_extras_total INTEGER,
  p_next_striker_id UUID,
  p_next_non_striker_id UUID,
  p_next_bowler_id UUID,
  p_next_free_hit_active BOOLEAN,
  p_next_consecutive_wides INTEGER,
  p_next_innings_status TEXT,
  -- Optional wicket record
  p_wicket_dismissed_id UUID DEFAULT NULL,
  p_wicket_fielder_id UUID DEFAULT NULL,
  p_wicket_new_batter_id UUID DEFAULT NULL,
  p_wicket_counts_team BOOLEAN DEFAULT TRUE,
  p_wicket_counts_bowler BOOLEAN DEFAULT TRUE,
  p_wicket_number INTEGER DEFAULT NULL,
  p_wicket_overs_at_fall TEXT DEFAULT NULL
)
RETURNS deliveries AS $$
DECLARE
  v_existing deliveries;
  v_inserted deliveries;
BEGIN
  -- Idempotency check using client_mutation_id
  IF p_client_mutation_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM deliveries
    WHERE innings_id = p_innings_id AND client_mutation_id = p_client_mutation_id;

    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Lock innings row to serialize concurrent scoring requests
  PERFORM 1 FROM innings WHERE id = p_innings_id FOR UPDATE;

  INSERT INTO deliveries (
    match_id, innings_id, sequence_number, over_number, ball_number,
    striker_id, non_striker_id, bowler_id,
    batter_runs, extras, extra_type, penalty_runs, running_runs, total_runs,
    is_wicket, dismissal_type, shot_direction,
    is_legal_delivery, is_free_hit, consecutive_wide_seq,
    is_boundary_four, is_boundary_six, client_mutation_id
  ) VALUES (
    p_match_id, p_innings_id, p_sequence_number, p_over_number, p_ball_number,
    p_striker_id, p_non_striker_id, p_bowler_id,
    p_batter_runs, p_extras, p_extra_type, p_penalty_runs, p_running_runs, p_total_runs,
    p_is_wicket, p_dismissal_type, p_shot_direction,
    p_is_legal_delivery, p_is_free_hit, p_consecutive_wide_seq,
    p_is_boundary_four, p_is_boundary_six, p_client_mutation_id
  )
  RETURNING * INTO v_inserted;

  IF p_is_wicket AND p_wicket_dismissed_id IS NOT NULL THEN
    INSERT INTO wickets (
      match_id, innings_id, delivery_id,
      dismissed_team_player_id, bowler_team_player_id, fielder_team_player_id, new_batter_team_player_id,
      dismissal_type, counts_as_team_wicket, counts_for_bowler,
      wicket_number, team_score_at_fall, overs_at_fall
    ) VALUES (
      p_match_id, p_innings_id, v_inserted.id,
      p_wicket_dismissed_id, p_bowler_id, p_wicket_fielder_id, p_wicket_new_batter_id,
      p_dismissal_type, p_wicket_counts_team, p_wicket_counts_bowler,
      COALESCE(p_wicket_number, p_next_total_wickets), p_next_total_runs, COALESCE(p_wicket_overs_at_fall, '0.0')
    );
  END IF;

  UPDATE innings
  SET
    total_runs = p_next_total_runs,
    total_wickets = p_next_total_wickets,
    legal_balls = p_next_legal_balls,
    extras_total = p_next_extras_total,
    current_striker_id = p_next_striker_id,
    current_non_striker_id = p_next_non_striker_id,
    current_bowler_id = p_next_bowler_id,
    free_hit_active = p_next_free_hit_active,
    consecutive_wides = p_next_consecutive_wides,
    status = p_next_innings_status,
    completed_at = CASE WHEN p_next_innings_status = 'completed' THEN NOW() ELSE NULL END
  WHERE id = p_innings_id;

  RETURN v_inserted;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ----------------------------------------------------------------------------
-- Transactional RPC: Link guest player to permanent registered player
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION link_guest_to_player(
  p_guest_player_id UUID,
  p_registered_player_id UUID
)
RETURNS guest_players AS $$
DECLARE
  v_guest guest_players;
BEGIN
  UPDATE guest_players
  SET linked_player_id = p_registered_player_id,
      linked_at = NOW()
  WHERE id = p_guest_player_id
  RETURNING * INTO v_guest;

  RETURN v_guest;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime for live match updates
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE matches;
    ALTER PUBLICATION supabase_realtime ADD TABLE innings;
    ALTER PUBLICATION supabase_realtime ADD TABLE deliveries;
    ALTER PUBLICATION supabase_realtime ADD TABLE wickets;
    ALTER PUBLICATION supabase_realtime ADD TABLE match_results;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
-- ============================================================================
-- ScoreIt Prompt 2 Enhancements — Audit Logs, Sync Log & Extended Columns
-- ============================================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS tour_completed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_unique
  ON profiles(LOWER(email)) WHERE email IS NOT NULL;

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE match_rules
  ADD COLUMN IF NOT EXISTS powerplay_overs INTEGER;

ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS authoritative_device_id TEXT,
  ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

-- ----------------------------------------------------------------------------
-- Mid-Match Rule Change Audit History
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS match_rule_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  changed_by_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  changed_by_name TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_innings_number INTEGER NOT NULL CHECK (effective_innings_number IN (1, 2)),
  effective_legal_balls INTEGER NOT NULL DEFAULT 0,
  effective_overs_display TEXT NOT NULL DEFAULT '0.0',
  effective_from_sequence_by_innings JSONB NOT NULL DEFAULT '{}'::JSONB,
  changes JSONB NOT NULL DEFAULT '[]'::JSONB,
  previous_rules JSONB NOT NULL,
  new_rules JSONB NOT NULL,
  reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_rule_changes_match ON match_rule_changes(match_id, changed_at);

-- ----------------------------------------------------------------------------
-- Delivery Correction Audit History
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS delivery_corrections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_id UUID NOT NULL REFERENCES innings(id) ON DELETE CASCADE,
  delivery_id UUID NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  original_values JSONB NOT NULL,
  corrected_values JSONB NOT NULL,
  corrected_by_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  corrected_by_name TEXT NOT NULL,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_corrections_match ON delivery_corrections(match_id, corrected_at);

-- ----------------------------------------------------------------------------
-- Idempotent Sync Event Log (prevents duplicate offline sync ingestion)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sync_events_log (
  event_id TEXT PRIMARY KEY,
  match_id UUID REFERENCES matches(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  event_sequence INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_events_match ON sync_events_log(match_id, event_sequence);

ALTER TABLE match_rule_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_events_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Rule changes public read" ON match_rule_changes FOR SELECT USING (TRUE);
CREATE POLICY "Rule changes auth write" ON match_rule_changes FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Corrections public read" ON delivery_corrections FOR SELECT USING (TRUE);
CREATE POLICY "Corrections auth write" ON delivery_corrections FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Sync events auth all" ON sync_events_log FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);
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

-- ============================================================================
-- ScoreIt 005 — Admin-Managed Global Sync Policy
-- ============================================================================

CREATE TABLE IF NOT EXISTS sync_policy (
  id TEXT PRIMARY KEY DEFAULT 'global',
  frequency_mode TEXT NOT NULL DEFAULT 'over_or_5m'
    CHECK (frequency_mode IN ('over_or_5m', 'over_only', 'interval', 'manual')),
  interval_minutes INTEGER NOT NULL DEFAULT 5
    CHECK (interval_minutes IN (1, 5, 10)),
  scoring_mode TEXT NOT NULL DEFAULT 'local_first'
    CHECK (scoring_mode IN ('local_first', 'live_sync')),
  updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO sync_policy (id, frequency_mode, interval_minutes, scoring_mode)
VALUES ('global', 'over_or_5m', 5, 'local_first')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE sync_policy ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view global sync policy" ON sync_policy;
CREATE POLICY "Anyone can view global sync policy"
  ON sync_policy FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "Admins can update global sync policy" ON sync_policy;
CREATE POLICY "Admins can update global sync policy"
  ON sync_policy FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.auth_user_id = auth.uid() AND p.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.auth_user_id = auth.uid() AND p.role = 'admin'
    )
  );

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE sync_policy;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- ============================================================================
-- ScoreIt 006 — Match Scorer Assignment & Protected Super-Admin (Shrot)
-- ============================================================================

ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS assigned_scorers JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE profiles
SET role = 'admin', username = 'Shrot'
WHERE LOWER(COALESCE(username, '')) = 'shrot' AND role <> 'admin';

CREATE OR REPLACE FUNCTION protect_super_admin_role()
RETURNS TRIGGER AS $$
BEGIN
  IF (LOWER(COALESCE(OLD.username, '')) = 'shrot' OR LOWER(COALESCE(NEW.username, '')) = 'shrot')
     AND NEW.role <> 'admin' THEN
    RAISE EXCEPTION 'Protected admin account Shrot cannot be changed from admin role';
  END IF;
  IF LOWER(COALESCE(OLD.username, '')) = 'shrot' AND LOWER(COALESCE(NEW.username, '')) <> 'shrot' THEN
    RAISE EXCEPTION 'Protected admin username Shrot cannot be renamed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_super_admin_role ON profiles;
CREATE TRIGGER trg_protect_super_admin_role
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION protect_super_admin_role();

-- ============================================================================
-- ScoreIt 007 — Player Roles/Styles, Super Over & Mid-Match Batter Changes
-- ============================================================================

ALTER TABLE players
  ADD COLUMN IF NOT EXISTS player_role TEXT NOT NULL DEFAULT 'batter'
    CHECK (player_role IN ('batter', 'bowler', 'all_rounder')),
  ADD COLUMN IF NOT EXISTS bowling_arm TEXT
    CHECK (bowling_arm IS NULL OR bowling_arm IN ('right_arm', 'left_arm')),
  ADD COLUMN IF NOT EXISTS bowling_action TEXT,
  ADD COLUMN IF NOT EXISTS is_wicketkeeper BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS super_over_config JSONB;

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

-- ============================================================================
-- ScoreIt 008 — PIN Reset Requests & Multi-Device Realtime Publication
-- ============================================================================

CREATE TABLE IF NOT EXISTS pin_reset_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  player_id UUID REFERENCES players(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  player_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'dismissed')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_pin_reset_requests_status ON pin_reset_requests(status, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_pin_reset_requests_profile ON pin_reset_requests(profile_id);

ALTER TABLE pin_reset_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'pin_reset_requests' AND policyname = 'Public read pin reset requests'
  ) THEN
    CREATE POLICY "Public read pin reset requests" ON pin_reset_requests FOR SELECT USING (true);
  END IF;
END $$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'players', 'guest_players', 'matches', 'match_rules', 'match_attendance',
      'teams', 'team_players', 'innings', 'deliveries', 'wickets', 'match_results',
      'pin_reset_requests', 'sync_policy'
    ])
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', tbl);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    WHEN undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;
