import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { credentials } from "@/db/schema";
import { audit } from "@/lib/audit";
import { deny, requireUser } from "@/lib/auth";
import { HttpError, methodNotAllowed, route } from "@/lib/http";

export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(request, "nurse", "admin");
  const { id } = await context.params;

  const [row] = await db
    .select({
      nurseId: credentials.nurseId,
      fileName: credentials.fileName,
      fileType: credentials.fileType,
      fileData: credentials.fileData,
    })
    .from(credentials)
    .where(eq(credentials.id, id));
  if (!row) throw new HttpError(404, "Credential not found");
  if (user.role === "nurse" && row.nurseId !== user.id) return deny(user, request);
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
