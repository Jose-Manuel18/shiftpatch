import { describe, expect, it } from "vitest";
import {
  FILE_ERROR,
  MAX_FILE_BYTES,
  UPLOAD_HINT,
  canUpload,
  fileProblem,
  standingOf,
} from "@/lib/client/nurse";
import { formatInstant, formatShiftLength, formatTimesheetHours, shiftSpan, weekday } from "@/lib/client/shift-time";

const file = { name: "license.pdf", size: 1000, lastModified: 1 };

describe("how a shift line is printed", () => {
  it("names the weekday from the date alone", () => {
    expect(weekday("2026-10-03")).toBe("Sat");
    expect(weekday("2026-10-04")).toBe("Sun");
    expect(weekday("2026-10-02")).toBe("Fri");
  });

  it("an end before the start, or equal to it, ends the next day (rule 20)", () => {
    expect(shiftSpan("19:00", "07:00").endsNextDay).toBe(true);
    expect(shiftSpan("08:00", "08:00").endsNextDay).toBe(true);
    expect(shiftSpan("07:00", "19:00").endsNextDay).toBe(false);
    // Touching shifts (rule 22) are plain shifts.
    expect(shiftSpan("07:00", "15:00").endsNextDay).toBe(false);
  });

  it("works the length out across midnight", () => {
    expect(shiftSpan("07:00", "19:00").minutes).toBe(720);
    expect(shiftSpan("19:00", "07:00").minutes).toBe(720);
    expect(shiftSpan("08:00", "08:00").minutes).toBe(1440);
    expect(formatShiftLength(shiftSpan("07:00", "19:00").minutes)).toBe("12 h");
    expect(formatShiftLength(shiftSpan("08:00", "08:00").minutes)).toBe("24 h");
    expect(formatShiftLength(shiftSpan("07:00", "14:30").minutes)).toBe("7 h 30 min");
  });

  it("prints a timesheet's hours as the decimal number the API and the CSV carry", () => {
    expect(formatTimesheetHours(12)).toBe("12 h");
    expect(formatTimesheetHours(7.5)).toBe("7.5 h");
    expect(formatTimesheetHours(24)).toBe("24 h");
    // More decimals than two are cut: 10 minutes is 0.1666... hours.
    expect(formatTimesheetHours(3.3333333333)).toBe("3.33 h");
    expect(formatTimesheetHours(0.1666666667)).toBe("0.17 h");
  });

  it("prints a shift's length beside its times in hours and minutes, which is not the timesheet's decimal", () => {
    expect(formatShiftLength(450)).toBe("7 h 30 min");
    expect(formatTimesheetHours(7.5)).not.toBe(formatShiftLength(450));
    expect(formatShiftLength(720)).toBe(formatTimesheetHours(12));
  });

  it("prints an instant in the viewer's clock, and an unreadable one as it came", () => {
    expect(formatInstant(new Date(2026, 10, 26, 9, 5).toISOString())).toBe("2026-11-26 09:05");
    expect(formatInstant("not a date")).toBe("not a date");
  });
});

describe("where the credential stands", () => {
  const today = "2026-11-27";
  it("approved: the latest expiry among the approved ones", () => {
    expect(standingOf([{ status: "approved", expiresOn: "2027-01-01" }], today)).toEqual({ kind: "approved", through: "2027-01-01" });
    expect(
      standingOf(
        [
          { status: "approved", expiresOn: "2026-06-01" },
          { status: "approved", expiresOn: "2027-06-01" },
          { status: "pending", expiresOn: "2030-01-01" },
        ],
        today,
      ),
    ).toEqual({ kind: "approved", through: "2027-06-01" });
  });

  it("an approved credential counts through its expiry day", () => {
    expect(standingOf([{ status: "approved", expiresOn: today }], today)).toEqual({ kind: "approved", through: today });
  });

  it("expired: every approved one has run out", () => {
    expect(standingOf([{ status: "approved", expiresOn: "2026-06-01" }], today)).toEqual({ kind: "expired", on: "2026-06-01" });
  });

  it("none: nothing approved, and whether a review is waiting", () => {
    expect(standingOf([], today)).toEqual({ kind: "none", pending: false });
    expect(standingOf([{ status: "rejected", expiresOn: "2027-01-01" }], today)).toEqual({ kind: "none", pending: false });
    expect(standingOf([{ status: "pending", expiresOn: "2027-01-01" }], today)).toEqual({ kind: "none", pending: true });
    // F20: the page asks for the latest approved credential only, with the pending count beside it.
    expect(standingOf([], today, true)).toEqual({ kind: "none", pending: true });
    expect(standingOf([], today, false)).toEqual({ kind: "none", pending: false });
    expect(standingOf([{ status: "approved", expiresOn: "2027-01-01" }], today, true)).toEqual({ kind: "approved", through: "2027-01-01" });
  });
});

describe("the file, checked before it is sent", () => {
  it("takes a PDF, a JPG and a PNG up to 4 MB", () => {
    expect(fileProblem({ name: "a.pdf", size: 10, type: "application/pdf" })).toBeUndefined();
    expect(fileProblem({ name: "a.jpg", size: 10, type: "image/jpeg" })).toBeUndefined();
    expect(fileProblem({ name: "a.png", size: MAX_FILE_BYTES, type: "image/png" })).toBeUndefined();
  });

  it("refuses with the server's own words", () => {
    expect(fileProblem({ name: "a.pdf", size: MAX_FILE_BYTES + 1, type: "application/pdf" })).toBe(FILE_ERROR);
    expect(fileProblem({ name: "a.pdf", size: 0, type: "application/pdf" })).toBe(FILE_ERROR);
    expect(fileProblem({ name: "a.gif", size: 10, type: "image/gif" })).toBe(FILE_ERROR);
    expect(fileProblem({ name: "a.docx", size: 10, type: "" })).toBe(FILE_ERROR);
    expect(FILE_ERROR).toBe("File must be a PDF, JPG or PNG under 4 MB");
  });

  it("trusts the extension only when the browser gave no type", () => {
    expect(fileProblem({ name: "SCAN.JPEG", size: 10, type: "" })).toBeUndefined();
    expect(fileProblem({ name: "scan.exe", size: 10, type: "image/png" })).toBeUndefined();
  });
});

describe("the upload button (owner, 2026-11-30: nothing uploads until it is pressed)", () => {
  it("can be pressed only once a file and a full date are both set", () => {
    expect(canUpload(file, "2027-01-01")).toBe(true);
    expect(canUpload(undefined, "2027-01-01")).toBe(false);
    expect(canUpload(file, "")).toBe(false);
  });

  it("waits for a year of four digits: 0002 and 0202 are on the way to 2027", () => {
    expect(canUpload(file, "0002-01-01")).toBe(false);
    expect(canUpload(file, "0202-01-01")).toBe(false);
    expect(canUpload(file, "0999-01-01")).toBe(false);
    expect(canUpload(file, "1000-01-01")).toBe(true);
    expect(canUpload(file, "2027-02-30")).toBe(false);
  });

  it("says the button sends, never that it uploads by itself", () => {
    expect(UPLOAD_HINT).toContain("then press Upload credential");
    expect(UPLOAD_HINT).not.toMatch(/as soon as|by itself/);
  });
});
