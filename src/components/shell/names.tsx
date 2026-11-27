"use client";

// Names in place of ids (DESIGN.md "Names"). `useNames(ids)` takes the ids a page of rows carries and asks
// `GET /api/directory?ids=` once for the ones it does not know yet, never once per row. `<PersonName>` prints the name
// when it is known and the id, in the mono cut, until then and wherever the server leaves a person out. Nothing waits for it.
//
// The cache is per signed-in person: what one viewer may see is not what the next one may.

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { chunkIds, idsToAsk, parsePeople } from "@/lib/client/directory";
import { useSession } from "./session";

type Cache = { known: Map<string, string>; asked: Set<string> };
const caches = new Map<string, Cache>();

function cacheFor(viewer: string): Cache {
  let cache = caches.get(viewer);
  if (!cache) {
    cache = { known: new Map(), asked: new Set() };
    caches.set(viewer, cache);
  }
  return cache;
}

/** Returns the name for an id, or undefined while it is unknown or hidden from this viewer. */
export function useNames(ids: readonly (string | null | undefined)[]): (id: string | null | undefined) => string | undefined {
  const { user } = useSession();
  const viewer = user?.id ?? "";
  const [, setVersion] = useState(0);
  // The ids as one stable string, so a new array each render does not ask again.
  const key = [...new Set(ids.filter((id): id is string => Boolean(id)))].sort().join("\n");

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
          for (const person of parsePeople(data)) cache.known.set(person.id, person.name);
          // Ids the server left out are hidden from this viewer. Ask once, then keep showing the id.
          for (const id of chunk) cache.asked.add(id);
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

/** A person: their name when the viewer may see it, otherwise the id in the mono cut. Never blank, never "Unknown". */
export function PersonName({ id, nameOf }: { id: string; nameOf: (id: string) => string | undefined }) {
  const name = nameOf(id);
  return name ? <>{name}</> : <span className="mono">{id}</span>;
}
