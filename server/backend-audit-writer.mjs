// Keep log I/O off the game request loop. Do not queue an unbounded number of
// writes if the process's external collector is paused or unavailable.
export function createAdminAuditWriter(append) {
  if (typeof append !== 'function') throw new TypeError('An audit sink is required');
  let inFlight = false;
  return ({ actor, report, status, at }) => {
    if (inFlight) return Promise.reject(new Error('Admin audit sink is busy'));
    if ((actor !== null && (typeof actor !== 'string' || !/^[0-9a-f]{64}$/.test(actor))) ||
        !['player', 'players', 'player_xlsx', 'players_xlsx', 'research_xlsx', 'admin_revoke'].includes(report) || !Number.isInteger(status) || status < 100 || status > 599 ||
        typeof at !== 'string' || at.length !== 24 || !Number.isFinite(Date.parse(at))) {
      return Promise.reject(new Error('Invalid admin audit record'));
    }
    const line = Buffer.from(JSON.stringify({ event: 'cardiosim_admin_report', actor, report, status, at }) + '\n');
    inFlight = true;
    return new Promise((resolve, reject) => {
      let done = false;
      function finish(error, written) {
        if (done) return;
        done = true;
        inFlight = false;
        if (error || written !== line.length) reject(new Error('Admin audit sink unavailable'));
        else resolve();
      }
      try { append(line, finish); }
      catch (error) { finish(error); }
    });
  };
}
