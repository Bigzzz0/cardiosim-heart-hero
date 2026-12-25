let started = false;

/**
 * Fetches the patient room's files while the student reads, a few at a time and behind everything
 * else, so the first case opens from the browser's own store. The build writes the list into
 * index.html (scripts/early-chunks.mjs); `vite dev` has none.
 */
export async function warmRoom() {
  const list = document.getElementById('room-files')?.textContent;
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (started || !list || connection?.saveData) return;
  started = true;
  const files: string[] = JSON.parse(list);
  await Promise.all([0, 1, 2].map(async () => {
    // A file that does not arrive is simply asked for again by the room.
    for (let file = files.shift(); file; file = files.shift())
      await fetch(file, { priority: 'low' } as RequestInit).then(answer => answer.blob()).catch(() => {});
  }));
}
