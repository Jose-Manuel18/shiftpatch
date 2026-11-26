import { audit } from "@/lib/audit";
import { expiredSessionCookie, requireUser } from "@/lib/auth";
import { methodNotAllowed, route } from "@/lib/http";

// Signs a browser out by expiring the session cookie (B7). It needs a sign-in like every route (rule 26), header or cookie.
// A header token cannot be revoked: it stays valid until it expires, as the spec's flow has no logout.
export const POST = route(async (request) => {
  const user = await requireUser(request);
  await audit({ actorId: user.id, action: "auth.logout", outcome: "ok" });
  return new Response(null, { status: 204, headers: { "Set-Cookie": expiredSessionCookie() } });
});

export { methodNotAllowed as DELETE, methodNotAllowed as GET, methodNotAllowed as PATCH, methodNotAllowed as PUT };
