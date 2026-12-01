import { audit } from "./audit";
import { today } from "./credentials";

/** UTF-8 byte-order mark. Without it Excel reads the file as ANSI and garbles accented names. */
export const BYTE_ORDER_MARK = "﻿";

/** How many rows one database round trip fetches while a file streams out. */
export const CSV_BATCH_SIZE = 1000;

// A cell that starts with one of these is run as a formula by Excel, Sheets and LibreOffice (OWASP "CSV injection").
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;

/**
 * One cell as RFC 4180 text. `null` is an empty cell, numbers are written as they are, dates as ISO text and
 * objects as JSON text. Text that a spreadsheet would run as a formula gets a `'` in front.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  let text = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const csvLine = (cells: readonly unknown[]) => cells.map(csvCell).join(",") + "\r\n";

type Batch<Row> = { rows: Row[]; total: number };

type Download<Row> = {
  /** `audit-log` gives `audit-log-2026-11-26.csv`. */
  name: string;
  /** The columns, in order. Each is a field of the list's own row, so file and list can never drift apart. */
  columns: readonly (keyof Row & string)[];
  /** The first batch, with the full count. Fetched before the answer starts, so a bad query is still a JSON error. */
  first: Batch<Row>;
  /**
   * The rows after the ones already sent, in the list's order. `last` is the last row sent, so a list on its default order can
   * page by keyset (F20: no OFFSET, so a late batch reads only its own rows, and a row added mid-export never shifts the next
   * batch); `offset` is how many were sent, for a list sorted another way.
   */
  next: (offset: number, last: Row) => Promise<Row[]>;
  /**
   * Runs once: after the last row (`complete` true; a failure here fails the download), or when the download
   * fails or the downloader stops halfway (`complete` false), so rows that already left are still on record.
   */
  done: (rows: number, complete: boolean) => Promise<void>;
};

/**
 * Streams every row as a CSV file, one batch at a time, so a log with years of history never sits in memory.
 * If a later batch fails the stream errors, so a half file never looks complete.
 */
export function csvResponse<Row extends Record<string, unknown>>({ name, columns, first, next, done }: Download<Row>): Response {
  const encoder = new TextEncoder();
  let sent = 0;
  let last: Row | undefined;
  let started = false;
  let finished = false;
  const finish = async (complete: boolean) => {
    if (finished) return;
    finished = true;
    await done(sent, complete);
  };

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const rows = started ? (last ? await next(sent, last) : []) : first.rows;
        let chunk = started ? "" : BYTE_ORDER_MARK + csvLine(columns);
        started = true;
        for (const row of rows) chunk += csvLine(columns.map((column) => row[column]));
        sent += rows.length;
        if (rows.length > 0) last = rows[rows.length - 1];
        controller.enqueue(encoder.encode(chunk));
        if (rows.length === 0 || sent >= first.total) {
          await finish(true);
          controller.close();
        }
      } catch (error) {
        console.error(error);
        await finish(false).catch(console.error);
        controller.error(error);
      }
    },
    async cancel() {
      await finish(false).catch(console.error);
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-${today()}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Total-Count": String(first.total),
    },
  });
}

/** Writes the one `ok` audit row for an export: who, which filters, how many rows, and `complete: false` if it stopped early. */
export const auditExport = (actorId: string, action: string, filters: Record<string, unknown>) => (rows: number, complete: boolean) =>
  audit({ actorId, action, outcome: "ok", detail: complete ? { filters, rows } : { filters, rows, complete: false } });
