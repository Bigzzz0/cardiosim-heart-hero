-- Cloudflare D1 schema for CardioSim Heart Hero (Phase 5E)
-- Compatible with SQLite 3 / Cloudflare D1. Apply with:
--   npx wrangler d1 execute cardiosim-db --remote --file=cloudflare/schema.sql

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('kku', 'gmail'))
);

CREATE TABLE IF NOT EXISTS rounds (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  round_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (player_id, round_id)
);

CREATE TABLE IF NOT EXISTS certificates (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, issued_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS earned_case_passes (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, case_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL, payload TEXT NOT NULL, verified_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id, case_id, attempt_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);

-- Events may arrive before their round when a device reconnects.
CREATE TABLE IF NOT EXISTS play_events (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  received_at TEXT NOT NULL,
  PRIMARY KEY (player_id, event_id)
);

CREATE TABLE IF NOT EXISTS round_order (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  round_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  PRIMARY KEY (player_id, round_id)
);

-- Append-only revision history for research data integrity (never overwrites prior revisions).
CREATE TABLE IF NOT EXISTS round_revisions (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  round_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  payload_sha256 TEXT NOT NULL,
  step TEXT NOT NULL,
  pre_score INTEGER,
  post_score INTEGER,
  case1_score INTEGER,
  case2_score INTEGER,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (player_id, round_id, revision)
);

-- Server-side Case-01 / Case-02 score reconciliation statuses (non-destructive; original scores stay intact).
CREATE TABLE IF NOT EXISTS case_verifications (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  round_id TEXT NOT NULL,
  case_id TEXT NOT NULL CHECK(case_id IN ('case-01', 'case-02')),
  revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('VERIFIED', 'INCOMPLETE', 'REVIEW_REQUIRED')),
  reported_score INTEGER,
  reported_mistakes INTEGER NOT NULL,
  reported_hints INTEGER NOT NULL,
  server_mistakes INTEGER NOT NULL,
  server_successes INTEGER NOT NULL,
  event_count INTEGER NOT NULL,
  reasons TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  PRIMARY KEY (player_id, round_id, case_id)
);

CREATE TABLE IF NOT EXISTS revoked_admins (
  subject TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL
);

-- Stateless multi-isolate Worker sessions (stores SHA-256 hash of cookie key, never raw token).
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('kku', 'gmail')),
  role TEXT NOT NULL CHECK(role IN ('player', 'admin')),
  expires_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_flows (
  token_hash TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL
);

-- Fixed-window rate limit buckets (classroom-Wi-Fi-safe per-account + auth start guards).
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start_ms INTEGER NOT NULL,
  count INTEGER NOT NULL
);

-- Durable, PII-free, fail-closed admin audit log (stores HMAC actor pseudonym only).
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT,
  report TEXT NOT NULL,
  status INTEGER NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS events_round_idx
  ON play_events(player_id, json_extract(payload, '$.roundId'));

CREATE INDEX IF NOT EXISTS events_timeline_idx
  ON play_events(player_id, json_extract(payload, '$.atMs'));

CREATE INDEX IF NOT EXISTS sessions_user_idx
  ON sessions(user_id);

CREATE INDEX IF NOT EXISTS sessions_expiry_idx
  ON sessions(expires_at_ms);

CREATE INDEX IF NOT EXISTS oauth_flows_expiry_idx
  ON oauth_flows(expires_at_ms);

CREATE INDEX IF NOT EXISTS rate_limits_window_idx
  ON rate_limits(window_start_ms);

CREATE INDEX IF NOT EXISTS admin_audit_at_idx
  ON admin_audit_logs(at);

CREATE VIEW IF NOT EXISTS report_events AS
  SELECT rowid AS seq, player_id, event_id, received_at, payload,
    json_extract(payload, '$.roundId') AS round_id,
    json_extract(payload, '$.attemptId') AS attempt_id,
    json_extract(payload, '$.caseId') AS case_id,
    json_extract(payload, '$.stageId') AS stage_id,
    json_extract(payload, '$.kind') AS kind,
    json_extract(payload, '$.itemId') AS item_id,
    json_extract(payload, '$.targetId') AS target_id,
    json_extract(payload, '$.reason') AS reason,
    json_extract(payload, '$.atMs') AS at_ms
  FROM play_events;

-- Prevent removal of a participant and cascading loss of study history.
-- Does not change existing rows or interfere with account updates or logout.
CREATE TRIGGER IF NOT EXISTS protect_research_player
BEFORE DELETE ON players
BEGIN
  SELECT RAISE(ABORT, 'research_player_delete_blocked');
END;
