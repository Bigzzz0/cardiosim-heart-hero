-- Server-verified full-case attempt proofs; latest research scores stay intact.
CREATE TABLE IF NOT EXISTS earned_case_passes (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, case_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL, payload TEXT NOT NULL, verified_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id, case_id, attempt_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);
