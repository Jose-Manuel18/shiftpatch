import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { credentials, credentialStatus } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { MAX_FILE_BYTES, selectCredentials } from "@/lib/credentials";
import { HttpError, json, methodNotAllowed, pageQuery, readQuery, route, totalHeader } from "@/lib/http";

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
  return json(created, 201);
});

const Query = z.object({
  ...pageQuery,
  status: z.enum(credentialStatus.enumValues).optional(),
  nurseId: z.string().optional(),
});

export const GET = route(async (request: Request) => {
  const user = await requireUser(request, "nurse", "admin");
  const query = readQuery(request, Query);

  const conditions: SQL[] = [];
  if (user.role === "nurse") conditions.push(eq(credentials.nurseId, user.id));
  else {
    if (query.status) conditions.push(eq(credentials.status, query.status));
    if (query.nurseId) conditions.push(eq(credentials.nurseId, query.nurseId));
  }
  const where = and(...conditions);

  const [rows, [{ total }]] = await Promise.all([
    selectCredentials()
      .where(where)
      .orderBy(desc(credentials.createdAt), desc(credentials.id))
      .limit(query.limit ?? 50)
      .offset(query.offset),
    db.select({ total: count() }).from(credentials).where(where),
  ]);
  return json({ credentials: rows }, 200, totalHeader(total));
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as PUT };
