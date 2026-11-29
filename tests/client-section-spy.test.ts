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

  // The nurse's page on a desk: My shifts beside Open shifts, then Credential beside Timesheets.
  const rows = (first: number, second: number) => [
    { id: "mine", top: first },
    { id: "open", top: first },
    { id: "credential", top: second },
    { id: "times", top: second },
  ];

  it("takes the first of two sections that sit side by side", () => {
    expect(currentSection(rows(300, 900), 120)).toBe("mine");
    expect(currentSection(rows(-40, 560), 120)).toBe("mine");
    expect(currentSection(rows(-700, 100), 120)).toBe("credential");
  });

  it("keeps the one the person chose among sections side by side, and only among them", () => {
    expect(currentSection(rows(300, 900), 120, { chosen: "open" })).toBe("open");
    expect(currentSection(rows(-40, 560), 120, { chosen: "open" })).toBe("open");
    expect(currentSection(rows(-700, 100), 120, { chosen: "times" })).toBe("times");
    // The page has moved on to the next row: a choice in the row above no longer holds.
    expect(currentSection(rows(-700, 100), 120, { chosen: "open" })).toBe("credential");
  });

  it("takes the first of the last row at the bottom of the page, or the one the person chose", () => {
    expect(currentSection(rows(-700, 300), 120, { atBottom: true, viewport: 900 })).toBe("credential");
    expect(currentSection(rows(-700, 300), 120, { atBottom: true, viewport: 900, chosen: "times" })).toBe("times");
    expect(currentSection(rows(-700, 300), 120, { atBottom: true, viewport: 900, chosen: "credential" })).toBe("credential");
  });

  it("reads a page that fits in the window from its first section, unless the person chose another", () => {
    expect(currentSection(rows(300, 700), 120, { atBottom: true, atTop: true, viewport: 1200 })).toBe("mine");
    expect(currentSection(rows(300, 700), 120, { atBottom: true, atTop: true, viewport: 1200, chosen: "credential" })).toBe("credential");
    expect(currentSection(at(300, 600, 900), 120, { atBottom: true, atTop: true, viewport: 1200 })).toBe("s1");
  });

  it("does not let a choice far down the page win before its section is reached", () => {
    expect(currentSection(at(-400, 100, 800), 120, { chosen: "s3" })).toBe("s2");
  });

  it("says nothing when the page has no sections", () => {
    expect(currentSection([], 120)).toBeUndefined();
  });
});
