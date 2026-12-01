"use client";

// Names in place of ids (DESIGN.md "Names"). `usePeople(ids)` takes the ids a page of rows carries and asks
// `GET /api/directory?ids=` once for the ones it does not know yet, never once per row. `<PersonName>` prints the name
// when it is known and the id, in the mono cut, until then and wherever the server leaves a person out. Nothing waits for it.
// Where the viewer may open the person's page (the admin, for a nurse or an agency), the name is a link.
//
// The cache is per signed-in person: what one viewer may see is not what the next one may.

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { chunkIds, idsToAsk, parsePeople, trimOldest, type Person } from "@/lib/client/directory";
import { kindOfPerson, linkFor, type RecordKind } from "@/lib/client/links";
import { useSession } from "./session";

type Cache = { known: Map<string, Person>; asked: Set<string> };
const caches = new Map<string, Cache>();

function cacheFor(viewer: string): Cache {
  let cache = caches.get(viewer);
  if (!cache) {
    cache = { known: new Map(), asked: new Set() };
    caches.set(viewer, cache);
  }
  return cache;
}

/** F20: only the signed-in person's names are kept. Signing out, or signing in as someone else, forgets the others. */
function forgetOthers(viewer: string) {
  for (const key of caches.keys()) if (key !== viewer) caches.delete(key);
}

export type People = (id: string | null | undefined) => Person | undefined;

/** Returns the person for an id, or undefined while it is unknown or hidden from this viewer. */
export function usePeople(ids: readonly (string | null | undefined)[]): People {
  const { user } = useSession();
  const viewer = user?.id ?? "";
  const [, setVersion] = useState(0);
  // The ids as one stable string, so a new array each render does not ask again.
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join("\n");

  useEffect(() => forgetOthers(viewer), [viewer]);

  useEffect(() => {
    if (viewer === "" || key === "") return;
    const cache = cacheFor(viewer);
    const wanted = idsToAsk(key.split("\n"), cache.known, cache.asked);
    if (wanted.length === 0) return;
    let cancelled = false;
    void (async () => {
      for (const chunk of chunkIds(wanted)) {
        try {
          const { data } = await api.get("/api/directory", { ids: chunk.join(",") });
          for (const person of parsePeople(data)) cache.known.set(person.id, person);
          // Ids the server left out are hidden from this viewer. Ask once, then keep showing the id.
          for (const id of chunk) cache.asked.add(id);
          // F20: bounded, so a long day of paging never grows the page's memory without end.
          // A name dropped from memory is asked for again, so it also leaves the "already asked" list.
          for (const id of trimOldest(cache.known)) cache.asked.delete(id);
          trimOldest(cache.asked);
        } catch {
          // The id keeps showing. The next page asks again.
        }
        if (cancelled) return;
        setVersion((version) => version + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, viewer]);

  return (id) => (id && viewer !== "" ? cacheFor(viewer).known.get(id) : undefined);
}

/**
 * A person: their name when the viewer may see it, otherwise the id in the mono cut. Never blank, never "Unknown". A link to
 * their page when the viewer may open it. `kind` says what the column holds when the directory has not answered yet (a
 * `claimedBy` is always a nurse), so the id is already a link before the name arrives.
 */
export function PersonName({ id, people, kind }: { id: string; people: People; kind?: RecordKind }) {
  const { user } = useSession();
  const person = people(id);
  const label = person ? <>{person.name}</> : <span className="mono">{id}</span>;
  const target = person ? kindOfPerson(person.role) : kind;
  const href = target ? linkFor(target, id, user?.role) : undefined;
  return href ? <Link href={href}>{label}</Link> : label;
}
