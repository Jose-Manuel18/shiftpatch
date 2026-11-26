import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { shifts } from "@/db/schema";

const claim = (shiftId: string, nurseId: string) =>
  db
    .update(shifts)
    .set({ status: "filled", claimedBy: nurseId })
    .where(and(eq(shifts.id, shiftId), eq(shifts.status, "open")))
    .returning({ id: shifts.id });

const post = (date: string, startTime: string, endTime: string) =>
  db.insert(shifts).values({ agencyId: "agency-b", role: "RN", date, startTime, endTime }).returning({ id: shifts.id });

describe("database rules", () => {
  it("loads the seed data and numbers new shifts after it", async () => {
    expect(await db.select({ id: shifts.id }).from(shifts).orderBy(shifts.id)).toEqual([
      { id: "shift-1" },
      { id: "shift-2" },
      { id: "shift-3" },
    ]);
    expect(await post("2026-10-05", "07:00", "19:00")).toEqual([{ id: "shift-4" }]);
  });

  it("lets a nurse hold touching shifts (rule 22): shift-1 ends when shift-2 starts", async () => {
    expect(await claim("shift-1", "nurse-1")).toEqual([{ id: "shift-1" }]);
  });

  it("refuses a shift that overlaps one the nurse already holds (rule 23)", async () => {
    const [overlapping] = await post("2026-10-03", "18:00", "20:00"); // nurse-1 holds shift-2, 07:00 to 19:00
    await expect(claim(overlapping.id, "nurse-1")).rejects.toMatchObject({ cause: { code: "23P01" } });
  });

  it("treats a night shift as ending the next day (rule 20)", async () => {
    const [night] = await post("2026-10-02", "22:00", "08:00"); // runs into shift-2's morning
    await expect(claim(night.id, "nurse-1")).rejects.toMatchObject({ cause: { code: "23P01" } });
  });

  it("lets only one of two simultaneous claims win (rule 28)", async () => {
    const results = await Promise.all([claim("shift-3", "nurse-1"), claim("shift-3", "nurse-2")]);
    expect(results.flat()).toHaveLength(1);
  });
});
