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
