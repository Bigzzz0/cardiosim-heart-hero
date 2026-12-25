// The browser checks reopen saved rounds from the sign-in lobby's Guest history.
// Plain DOM and IndexedDB only, so it also works against the production build.
export const guestOwner = 'cardiosim-guest:prototype';

// Bind this tab to Guest, so opening ?backend=1 asks the server for no account.
export const markGuestTab = page => page.evaluate(() => sessionStorage.setItem('cardiosim.backend.tab.v1', 'guest'));

// Fixture step: hand rounds created by the classroom entry form to the Guest owner.
export const adoptAsGuest = (page, studentId) => page.evaluate(({ studentId, guestOwner }) =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('cardiosim.course', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('rounds', 'readwrite');
      let moved = 0;
      tx.oncomplete = () => { db.close(); resolve(moved); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      const store = tx.objectStore('rounds');
      const all = store.getAll();
      all.onsuccess = () => {
        for (const round of all.result) {
          if (round.owner !== studentId) continue;
          round.owner = round.telemetry.student.studentId = guestOwner;
          store.put(round);
          moved++;
        }
      };
    };
  }), { studentId, guestOwner });

// From a ?backend=1 page: pass the cover if it is up and return the history rows.
export async function guestHistory(page) {
  const lobby = page.locator('#backend-history-title');
  const cover = page.locator('.illustrated-cover-start .illustrated-button').first();
  await cover.or(lobby).first().waitFor();
  if (await cover.isVisible()) await cover.click();
  await lobby.waitFor();
  return page.locator('.backend-history li');
}
