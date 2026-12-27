-- Additive migration (Cybersecurity Hardening Phase 2):
-- Append-only revision history table for research data integrity tracking.
-- Non-destructive: never drops, truncates, or modifies existing players/rounds/play_events rows.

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
