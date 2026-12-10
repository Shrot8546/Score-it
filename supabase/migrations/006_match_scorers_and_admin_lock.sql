-- ============================================================================
-- ScoreIt 006 — Match Scorer Assignment & Protected Super-Admin (Shrot)
-- ============================================================================

ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS assigned_scorers JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Ensure protected admin Shrot always remains admin and cannot be renamed or downgraded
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
