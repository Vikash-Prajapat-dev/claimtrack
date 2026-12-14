import { claimWriters } from "@/lib/roles";
import { apiRoute, json, readJson } from "@/server/api";
import { addEvent } from "@/server/claims";

export const POST = apiRoute(claimWriters, async (request, { user, params }) =>
  json(await addEvent(user.id, params.id!, await readJson(request)), 201),
);
