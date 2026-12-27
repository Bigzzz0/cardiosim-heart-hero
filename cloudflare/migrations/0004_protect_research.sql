-- Prevent removal of a participant and cascading loss of study history.
-- Does not change existing rows or interfere with account updates or logout.
CREATE TRIGGER IF NOT EXISTS protect_research_player
BEFORE DELETE ON players
BEGIN
  SELECT RAISE(ABORT, 'research_player_delete_blocked');
END;
