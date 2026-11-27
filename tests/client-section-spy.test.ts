import { describe, expect, it } from "vitest";
import { currentSection } from "@/lib/client/section-spy";

const at = (...tops: number[]) => tops.map((top, i) => ({ id: `s${i + 1}`, top }));

describe("which section is being read", () => {
  it("is the first one before any has reached the line", () => {
    expect(currentSection(at(300, 900, 1500), 120)).toBe("s1");
  });

  it("is the last one whose top edge has passed the line", () => {
    expect(currentSection(at(-400, 100, 800), 120)).toBe("s2");
    expect(currentSection(at(-1200, -600, 110), 120)).toBe("s3");
  });

  it("counts a section whose top sits exactly on the line", () => {
    expect(currentSection(at(-10, 120, 800), 120)).toBe("s2");
  });

  it("is the last section at the bottom of the page, even when it is too short to reach the line", () => {
    expect(currentSection(at(-900, -300, 400), 120, { atBottom: true })).toBe("s3");
  });

  it("keeps the section the person chose at the bottom while it is on screen", () => {
    const tops = at(-900, 300, 650);
    expect(currentSection(tops, 120, { atBottom: true, viewport: 900, chosen: "s2" })).toBe("s2");
    // A choice that has scrolled off the screen no longer holds.
    expect(currentSection(at(-900, -50, 650), 120, { atBottom: true, viewport: 900, chosen: "s1" })).toBe("s3");
    expect(currentSection(tops, 120, { atBottom: true, viewport: 900, chosen: "nope" })).toBe("s3");
  });

  it("says nothing when the page has no sections", () => {
    expect(currentSection([], 120)).toBeUndefined();
  });
});
