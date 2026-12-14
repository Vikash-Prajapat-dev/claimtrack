import { claimReaders, claimWriters } from "@/lib/roles";
import { apiRoute, json, readJson } from "@/server/api";
import { createClaim, listClaims } from "@/server/claims";

export const GET = apiRoute(claimReaders, async (request) => {
  const q = new URL(request.url).searchParams.get("q") ?? undefined;
  return json({ claims: await listClaims({ q }) });
});

export const POST = apiRoute(claimWriters, async (request, { user }) =>
  json({ claim: await createClaim(user.id, await readJson(request)) }, 201),
);
