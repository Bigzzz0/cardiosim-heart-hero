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
