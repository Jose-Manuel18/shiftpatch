// F20: the client rules for lists at 10,000 x 10,000 scale: the pager, short counts, polling only what is on screen, the
// review inbox's order and the bounded names cache. No React here: these are the pure parts the screens use.

import { describe, expect, it } from "vitest";
import { reviewSort } from "@/lib/client/admin";
import { NAME_CACHE_MAX, trimOldest } from "@/lib/client/directory";
import { parseCounts } from "@/lib/client/fetch-list";
import { isStale, REFRESH_MS, shouldRefresh } from "@/lib/client/list-data";
import { compactCount, DEFAULT_ROWS, defaultsOf, jumpTarget, PAGE_SIZES, pageItems, parseListState } from "@/lib/client/list-state";

const params = (text: string) => new URLSearchParams(text);

describe("page sizes", () => {
  it("offers 5, 10, 15, 25, 50 and 100 rows, and every list opens on 5", () => {
    expect(PAGE_SIZES).toEqual([5, 10, 15, 25, 50, 100]);
    expect(DEFAULT_ROWS).toBe(5);
    expect(defaultsOf({ prefix: "x" }).rows).toBe(5);
    expect(parseListState(params("x.rows=15"), { prefix: "x" }).rows).toBe(15);
    expect(parseListState(params("x.rows=7"), { prefix: "x" }).rows).toBe(5);
  });
});

describe("pageItems: the page links", () => {
  it("lists every page up to 5", () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("keeps the first, the last and the pages next to the current one, with a gap for the rest", () => {
    expect(pageItems(5, 2000)).toEqual([1, "gap", 4, 5, 6, "gap", 2000]);
    expect(pageItems(1, 2000)).toEqual([1, 2, "gap", 2000]);
    expect(pageItems(2000, 2000)).toEqual([1, "gap", 1999, 2000]);
  });

  it("never puts a gap where one page would do", () => {
    expect(pageItems(3, 9)).toEqual([1, 2, 3, 4, "gap", 9]);
    expect(pageItems(4, 9)).toEqual([1, 2, 3, 4, 5, "gap", 9]);
    expect(pageItems(7, 9)).toEqual([1, "gap", 6, 7, 8, 9]);
  });

  it("keeps a page past the end inside the pages", () => {
    expect(pageItems(50, 6)).toEqual([1, "gap", 5, 6]);
  });
});

describe("jumpTarget: Go to page", () => {
  it("goes to a whole page inside 1..pages, and ignores what is not a number", () => {
    expect(jumpTarget("42", 2000)).toBe(42);
    expect(jumpTarget(" 7 ", 9)).toBe(7);
    expect(jumpTarget("0", 9)).toBe(1);
    expect(jumpTarget("99999", 9)).toBe(9);
    expect(jumpTarget("", 9)).toBeUndefined();
    expect(jumpTarget("abc", 9)).toBeUndefined();
  });
});

describe("compactCount: a pill's number", () => {
  it("is exact up to 9,999, then short", () => {
    expect(compactCount(0)).toBe("0");
    expect(compactCount(9_999)).toBe("9,999");
    expect(compactCount(10_000)).toBe("10k");
    expect(compactCount(12_400)).toBe("12.4k");
    expect(compactCount(12_499)).toBe("12.4k");
    expect(compactCount(120_000)).toBe("120k");
    expect(compactCount(999_999)).toBe("999k");
    expect(compactCount(1_234_567)).toBe("1.2M");
  });
});

describe("parseCounts", () => {
  it("reads the numbers of an includeCounts answer and drops anything else", () => {
    expect(parseCounts({ credentials: [], counts: { all: 4, pending: 1, bad: "x" } })).toEqual({ all: 4, pending: 1 });
    expect(parseCounts({ credentials: [] })).toBeUndefined();
    expect(parseCounts(null)).toBeUndefined();
  });
});

describe("refresh only what is on screen", () => {
  it("never refreshes a list whose section is scrolled away", () => {
    expect(shouldRefresh({ visible: true, paused: false, inFlight: false, onScreen: false })).toBe(false);
    expect(shouldRefresh({ visible: true, paused: false, inFlight: false, onScreen: true })).toBe(true);
    // A list outside any section counts as on screen, as before.
    expect(shouldRefresh({ visible: true, paused: false, inFlight: false })).toBe(true);
  });

  it("asks again at once when it comes back after more than one refresh", () => {
    expect(isStale(0, REFRESH_MS - 1)).toBe(false);
    expect(isStale(0, REFRESH_MS)).toBe(true);
  });
});

describe("reviewSort: the review inbox reads oldest first", () => {
  it("opens pending oldest first, everything else newest first, and keeps the admin's own choice", () => {
    expect(reviewSort("pending", "")).toBe("createdAt");
    expect(reviewSort("approved", "")).toBe("-createdAt");
    expect(reviewSort("all", "")).toBe("-createdAt");
    expect(reviewSort("pending", "-createdAt")).toBe("-createdAt");
    expect(reviewSort("pending", "nurseName")).toBe("nurseName");
    // A nurse's record page lists their own credentials newest first.
    expect(reviewSort("pending", "", "nurse-1")).toBe("-createdAt");
  });
});

describe("the names cache stays bounded", () => {
  it("keeps the newest entries and says which it dropped", () => {
    const cache = new Map(Array.from({ length: NAME_CACHE_MAX + 3 }, (_, i) => [`n-${i}`, i] as const));
    expect(trimOldest(cache)).toEqual(["n-0", "n-1", "n-2"]);
    expect(cache.size).toBe(NAME_CACHE_MAX);
    expect(cache.has("n-3")).toBe(true);
    expect(trimOldest(new Set(["a"]))).toEqual([]);
  });
});
