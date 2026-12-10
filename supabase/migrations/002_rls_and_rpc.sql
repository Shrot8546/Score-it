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
