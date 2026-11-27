import { z } from "zod";
import { readPreference, savePreference } from "@/lib/analytics/preference";
import { requireUser } from "@/lib/auth";
import { HttpError, json, methodNotAllowed, readBody, route } from "@/lib/http";

// The signed-in person's "Don't measure my use" switch (task I7). Any role, and only their own: the id comes from the token.
// `analyticsId` is what PostHog calls them (a pseudonym, never their id), null when they are opted out or there is no secret.
const noStore = { "Cache-Control": "private, no-store" };

export const GET = route(async (request) => {
  const user = await requireUser(request);
  const preference = await readPreference(request, user);
  if (!preference) throw new HttpError(404, "User not found");
  return json(preference, 200, noStore);
});

const Body = z.object({ optOut: z.boolean() });

export const PUT = route(async (request) => {
  const user = await requireUser(request);
  const { optOut } = await readBody(request, Body);
  const preference = await savePreference(request, user, optOut);
  if (!preference) throw new HttpError(404, "User not found");
  return json(preference, 200, noStore);
});

export { methodNotAllowed as DELETE, methodNotAllowed as PATCH, methodNotAllowed as POST };
