-- Additive migration (Cybersecurity Hardening Final):
-- Non-destructive server-side Case-01 & Case-02 score reconciliation status table.
-- Preserves all original learner/research scores in `rounds`; never deletes or overwrites scores.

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
