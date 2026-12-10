-- ============================================================================
-- Migration 008: PIN Reset Requests & Multi-Device Realtime Publication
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

-- Ensure all core tables emit Supabase Realtime events across connected devices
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
