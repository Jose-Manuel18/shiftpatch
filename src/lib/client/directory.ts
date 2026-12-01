// Names in place of ids (DESIGN.md "Names"). The shapes carry ids, and `GET /api/directory?ids=` turns a page's ids into
// names, one request per page, never one per row. A person the viewer may not see is simply left out of the answer, and
// the screen keeps printing the id. No React in this file.

/** The most ids one directory request takes. */
export const DIRECTORY_MAX_IDS = 100;

export type Person = { id: string; name: string; role: string };

/** The people out of a directory answer. Anything not shaped like one is dropped. */
export function parsePeople(data: unknown): Person[] {
  if (typeof data !== "object" || data === null || !("people" in data) || !Array.isArray(data.people)) return [];
  const people: Person[] = [];
  for (const entry of data.people as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, name, role } = entry as Record<string, unknown>;
    if (typeof id === "string" && typeof name === "string" && typeof role === "string") people.push({ id, name, role });
  }
  return people;
}

/** The ids still to ask for: not known yet, not already asked (a hidden person is asked about once), each once. */
export function idsToAsk(ids: readonly (string | null | undefined)[], known: ReadonlyMap<string, unknown>, asked: ReadonlySet<string>): string[] {
  const out = new Set<string>();
  for (const id of ids) if (id && !known.has(id) && !asked.has(id)) out.add(id);
  return [...out];
}

/** F20: the most names one signed-in person's page keeps in memory. An admin paging through 20,000 people never holds them all. */
export const NAME_CACHE_MAX = 2_000;

/**
 * F20: keeps the newest `max` entries of a cache that remembers in insertion order (a `Map` or a `Set`), dropping the oldest.
 * A dropped name is asked for again the next time a page shows it.
 */
export function trimOldest(cache: Map<string, unknown> | Set<string>, max = NAME_CACHE_MAX): string[] {
  const extra = cache.size - max;
  if (extra <= 0) return [];
  const dropped = [...cache.keys()].slice(0, extra);
  for (const key of dropped) cache.delete(key);
  return dropped;
}

export function chunkIds(ids: readonly string[], size = DIRECTORY_MAX_IDS): string[][] {
  const chunks: string[][] = [];
  for (let at = 0; at < ids.length; at += size) chunks.push(ids.slice(at, at + size));
  return chunks;
}
