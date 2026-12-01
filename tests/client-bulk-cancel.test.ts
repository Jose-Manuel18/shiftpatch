import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { BULK_LIMIT, bulkDefaultReason, cancelText, checkState, confirmText, needsConfirm, progressText, runBulkCancel, summarize, toggleAll, toggleId } from "@/lib/client/bulk-cancel";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("confirm and progress (F20)", () => {
  it("cancels one shift in one click, and asks once more for two or more", () => {
    expect(needsConfirm(1)).toBe(false);
    expect(needsConfirm(2)).toBe(true);
    expect(confirmText(25)).toBe("Confirm cancel 25 shifts");
    expect(confirmText(1)).toBe("Confirm cancel 1 shift");
  });

  it("reports each answer as it comes, refusals included, and says which one is running", async () => {
    const seen: [number, number][] = [];
    await runBulkCancel({
      ids: ["shift-1", "shift-2", "shift-3"],
      reason: "advance",
      concurrency: 1,
      cancel: async (id) => {
        if (id === "shift-2") throw new ApiError(409, "Shift is not claimed");
      },
      onProgress: (done, total) => seen.push([done, total]),
    });
    expect(seen).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(progressText(0, 25)).toBe("Cancelling 1 of 25…");
    expect(progressText(7, 25)).toBe("Cancelling 8 of 25…");
    expect(progressText(25, 25)).toBe("Cancelling 25 of 25…");
  });
});

describe("sending one cancel per shift", () => {
  it("sends each selected shift once, with the one reason, and reports every answer in order", async () => {
    const sent: [string, string][] = [];
    const outcome = await runBulkCancel({
      ids: ["shift-1", "shift-2", "shift-3"],
      reason: "advance",
      cancel: async (id, reason) => {
        sent.push([id, reason]);
      },
    });
    expect(sent.map(([id]) => id).sort()).toEqual(["shift-1", "shift-2", "shift-3"]);
    expect(new Set(sent.map(([, reason]) => reason))).toEqual(new Set(["advance"]));
    expect(outcome.results.map((result) => [result.id, result.ok])).toEqual([["shift-1", true], ["shift-2", true], ["shift-3", true]]);
    expect(outcome.notSent).toEqual([]);
  });

  it("never has more than the limit of requests running at once, and still finishes them all", async () => {
    let running = 0;
    let peak = 0;
    const ids = Array.from({ length: 20 }, (_, n) => `shift-${n + 1}`);
    const outcome = await runBulkCancel({
      ids,
      reason: "no-show",
      concurrency: 3,
      cancel: async () => {
        running += 1;
        peak = Math.max(peak, running);
        await wait(2);
        running -= 1;
      },
    });
    expect(peak).toBe(3);
    expect(outcome.results).toHaveLength(20);
  });

  it("a refusal does not stop the others: each shift is its own decision", async () => {
    const outcome = await runBulkCancel({
      ids: ["shift-1", "shift-2", "shift-3"],
      reason: "advance",
      cancel: async (id) => {
        if (id === "shift-2") throw new ApiError(409, "Shift is not claimed");
      },
    });
    expect(outcome.results).toEqual([
      { id: "shift-1", ok: true },
      { id: "shift-2", ok: false, message: "Shift is not claimed", status: 409 },
      { id: "shift-3", ok: true },
    ]);
  });

  it("a 401 stops sending: the session is gone and every later cancel would fail the same way", async () => {
    const sent: string[] = [];
    const outcome = await runBulkCancel({
      ids: ["shift-1", "shift-2", "shift-3", "shift-4"],
      reason: "advance",
      concurrency: 1,
      cancel: async (id) => {
        sent.push(id);
        if (id === "shift-2") throw new ApiError(401, "Not signed in");
      },
    });
    expect(sent).toEqual(["shift-1", "shift-2"]);
    expect(outcome.notSent).toEqual(["shift-3", "shift-4"]);
  });

  it("sends a shift once even if it was listed twice, and never more than a page", async () => {
    const sent: string[] = [];
    await runBulkCancel({ ids: ["shift-1", "shift-1"], reason: "advance", cancel: async (id) => void sent.push(id) });
    expect(sent).toEqual(["shift-1"]);
    const many = Array.from({ length: BULK_LIMIT + 20 }, (_, n) => `shift-${n + 1}`);
    const outcome = await runBulkCancel({ ids: many, reason: "advance", cancel: async () => undefined });
    expect(outcome.results).toHaveLength(BULK_LIMIT);
  });

  it("with nothing selected it sends nothing", async () => {
    const outcome = await runBulkCancel({ ids: [], reason: "advance", cancel: async () => Promise.reject(new Error("never")) });
    expect(outcome).toEqual({ results: [], notSent: [] });
  });
});

describe("the one banner", () => {
  const ok = (id: string) => ({ id, ok: true as const });
  const no = (id: string, message: string, status = 409) => ({ id, ok: false as const, message, status });

  it("all cancelled: a flat success line", () => {
    expect(summarize({ results: [ok("shift-1")], notSent: [] })).toEqual({ kind: "ok", message: "Shift cancelled" });
    expect(summarize({ results: [ok("shift-1"), ok("shift-2"), ok("shift-3")], notSent: [] })).toEqual({ kind: "ok", message: "3 shifts cancelled" });
  });

  it("mixed: how many went through, then each refusal in the server's exact words with its shifts", () => {
    const summary = summarize({
      results: [ok("shift-1"), no("shift-2", "Shift is not claimed"), no("shift-3", "Forbidden", 403), no("shift-4", "Shift is not claimed")],
      notSent: [],
    });
    expect(summary.kind).toBe("bad");
    expect(summary.message).toBe("1 of 4 shifts cancelled. Not cancelled: Shift is not claimed (shift-2, shift-4); Forbidden (shift-3).");
  });

  it("none went through: says so, and still names every refusal", () => {
    const summary = summarize({ results: [no("shift-1", "Shift is not claimed"), no("shift-2", "Shift is not claimed")], notSent: [] });
    expect(summary).toEqual({ kind: "bad", message: "No shifts cancelled of 2. Not cancelled: Shift is not claimed (shift-1, shift-2)." });
  });

  it("a long list of ids is cut after five, with how many more", () => {
    const results = Array.from({ length: 8 }, (_, n) => no(`shift-${n + 1}`, "Forbidden", 403));
    expect(summarize({ results, notSent: [] }).message).toBe("No shifts cancelled of 8. Not cancelled: Forbidden (shift-1, shift-2, shift-3, shift-4, shift-5 and 3 more).");
  });

  it("says how many were never sent", () => {
    expect(summarize({ results: [ok("shift-1")], notSent: ["shift-2"] }).message).toBe("1 of 2 shifts cancelled. 1 not sent.");
  });
});

describe("the reason and the selection", () => {
  const now = new Date(2026, 10, 27, 12, 0);

  it("starts on no-show only when every selected shift has already started", () => {
    expect(bulkDefaultReason([{ date: "2026-10-02", startTime: "07:00" }], now)).toBe("no-show");
    expect(bulkDefaultReason([{ date: "2026-10-02", startTime: "07:00" }, { date: "2026-12-01", startTime: "07:00" }], now)).toBe("advance");
    expect(bulkDefaultReason([], now)).toBe("advance");
  });

  it("words the button for one shift and for several", () => {
    expect(cancelText(1)).toBe("Cancel 1 shift");
    expect(cancelText(3)).toBe("Cancel 3 shifts");
  });

  it("ticks and unticks, and never grows past one page of 100", () => {
    const one = toggleId(new Set(), "shift-1");
    expect([...one]).toEqual(["shift-1"]);
    expect(toggleId(one, "shift-1").size).toBe(0);
    const full = new Set(Array.from({ length: BULK_LIMIT }, (_, n) => `shift-${n + 1}`));
    expect(toggleId(full, "shift-999").size).toBe(BULK_LIMIT);
  });

  it("the box in the heading ticks every filled shift of the page, or clears them all", () => {
    const page = ["shift-1", "shift-2", "shift-3"];
    expect(checkState(new Set(), page)).toBe("none");
    expect(checkState(new Set(["shift-2"]), page)).toBe("some");
    expect(checkState(new Set(page), page)).toBe("all");
    expect([...toggleAll(new Set(["shift-2"]), page)]).toEqual(page);
    expect(toggleAll(new Set(page), page).size).toBe(0);
    expect(toggleAll(new Set(), []).size).toBe(0);
  });
});
