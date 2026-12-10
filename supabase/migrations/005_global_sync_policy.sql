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
