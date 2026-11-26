import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { credentials } from "@/db/schema";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { HttpError, methodNotAllowed, route } from "@/lib/http";

export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request, "nurse", "admin");
  const { id } = await context.params;

  // A nurse is looked up by "this id AND this nurse" in one query, so an id that is not theirs and an id that
  // does not exist both answer 403 and ids cannot be probed. The admin may read any, so an unknown id is 404.
  const [row] = await db
    .select({
      fileName: credentials.fileName,
      fileType: credentials.fileType,
      fileData: credentials.fileData,
    })
    .from(credentials)
    .where(user.role === "nurse" ? and(eq(credentials.id, id), eq(credentials.nurseId, user.id)) : eq(credentials.id, id));
  if (!row) {
    if (user.role === "nurse") await deny(user, request);
    throw new HttpError(404, "Credential not found");
  }
  if (!row.fileData || !row.fileType) throw new HttpError(404, "Credential has no file");

  await audit({ actorId: user.id, action: "credential.download", outcome: "ok", target: id });

  const name = row.fileName ?? "credential";
  const fallback = name.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  return new Response(new Uint8Array(row.fileData), {
    headers: {
      "Content-Type": row.fileType,
      "Content-Disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST, methodNotAllowed as PUT };
