import { adminOnly } from "@/lib/roles";
import { apiRoute, readJson } from "@/server/api";
import { updatePayer } from "@/server/payers";

export const PATCH = apiRoute(adminOnly, async (request, { user, params }) =>
  Response.json({ payer: await updatePayer(user.id, params.id!, await readJson(request)) }),
);
