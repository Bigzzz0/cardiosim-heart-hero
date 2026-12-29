-- Additive: local-only legacy dates are never asserted as server receipts.
CREATE TABLE IF NOT EXISTS certificates (
  player_id TEXT NOT NULL, round_id TEXT NOT NULL, name TEXT NOT NULL,
  email TEXT NOT NULL, issued_at TEXT NOT NULL,
  PRIMARY KEY(player_id, round_id),
  FOREIGN KEY(player_id, round_id) REFERENCES rounds(player_id, round_id) ON DELETE CASCADE
);
