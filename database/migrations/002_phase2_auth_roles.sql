-- =============================================================================
-- SimuCity AI - Phase 2: RBAC Roles & Audit Log Enhancements (Migration 002)
-- =============================================================================

-- 1. Update users.role constraint to support Admin, City Planner, Analyst, Viewer
UPDATE users SET role = 'viewer' WHERE role = 'user';

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'city_planner', 'analyst', 'viewer'));

ALTER TABLE users ALTER COLUMN role SET DEFAULT 'viewer';

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS organization VARCHAR(150),
  ADD COLUMN IF NOT EXISTS job_title VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);

-- 2. Enhance audit_logs for security & administrative auditing
ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failure')),
  ADD COLUMN IF NOT EXISTS user_agent TEXT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
