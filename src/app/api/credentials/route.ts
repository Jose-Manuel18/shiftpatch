import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { credentials, credentialStatus } from "@/db/schema";
import { reportAfterResponse } from "@/lib/analytics/server";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { CREDENTIAL_SORT_FIELDS, listCredentials, MAX_FILE_BYTES, selectCredentials } from "@/lib/credentials";
import { withInstantWindow } from "@/lib/date-window";
import {
  HttpError,
  includeCountsQuery,
  json,
  methodNotAllowed,
  pageQuery,
  readQuery,
  route,
  searchQuery,
  sortQuery,
  totalHeader,
} from "@/lib/http";

const FILE_ERROR = "File must be a PDF, JPG or PNG under 4 MB";

const startsWith = (bytes: Uint8Array, magic: number[]) => magic.every((byte, i) => bytes[i] === byte);

/** The type comes from the file's first bytes, never from its name or declared type. */
function detectType(bytes: Uint8Array): string | undefined {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  return undefined;
}

const isCalendarDate = (value: string) => {
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const ExpiresOn = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, "Must be a real date");

export const POST = route(async (request: Request) => {
  const user = await requireUser(request, "nurse");

  const form = await request.formData().catch(() => {
    throw new HttpError(400, FILE_ERROR);
  });
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_FILE_BYTES) throw new HttpError(400, FILE_ERROR);
  const data = new Uint8Array(await file.arrayBuffer());
  const fileType = detectType(data);
  if (!fileType) throw new HttpError(400, FILE_ERROR);

  const expiresOn = ExpiresOn.safeParse(form.get("expiresOn"));
  if (!expiresOn.success) throw new HttpError(400, `expiresOn: ${expiresOn.error.issues[0].message}`);

  const fileName = file.name.split(/[\\/]/).pop()?.slice(0, 255) || "file";

  const created = await db.transaction(async (tx) => {
    // Serialize uploads per nurse so two concurrent requests cannot leave two pending rows (AGENTS.md rule 44).
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${user.id}))`);
    // A new upload replaces the nurse's earlier unreviewed one, so nobody can fill the database with files.
    await tx.delete(credentials).where(and(eq(credentials.nurseId, user.id), eq(credentials.status, "pending")));
    const [row] = await tx
      .insert(credentials)
      .values({ nurseId: user.id, expiresOn: expiresOn.data, fileName, fileType, fileData: Buffer.from(data) })
      .returning({ id: credentials.id });
    await audit(
      { actorId: user.id, action: "credential.upload", outcome: "ok", target: row.id, detail: { fileType } },
      tx,
    );
    const [credential] = await selectCredentials(tx).where(eq(credentials.id, row.id));
    return credential;
  });
  reportAfterResponse(request, user, { name: "credential_uploaded" }); // no file name, no type, no date: only that it happened
  return json(created, 201);
});

const Query = withInstantWindow({
  ...pageQuery,
  ...searchQuery,
  ...sortQuery(CREDENTIAL_SORT_FIELDS),
  ...includeCountsQuery,
  status: z.enum(credentialStatus.enumValues).optional(),
  nurseId: z.string().optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request, "nurse", "admin");
  const query = readQuery(request, Query);

  // A nurse sees only their own, whatever they ask for, and may narrow them by status (F20: the standing line asks for the
  // latest approved one). Only the admin can filter by nurse.
  const scope = user.role === "nurse" ? { nurseId: user.id, status: query.status } : { nurseId: query.nurseId, status: query.status };
  const { credentials: rows, total, counts } = await listCredentials({
    ...scope,
    withCounts: query.includeCounts,
    q: query.q,
    sort: query.sort,
    limit: query.limit ?? 50,
    offset: query.offset,
    from: query.from,
    to: query.to,
    tz: query.tz,
  });
  return json(counts ? { credentials: rows, counts } : { credentials: rows }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as PUT };
