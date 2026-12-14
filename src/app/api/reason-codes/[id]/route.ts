import { adminOnly } from "@/lib/roles";
import { apiRoute, readJson } from "@/server/api";
import { updateReasonCode } from "@/server/reason-codes";

export const PATCH = apiRoute(adminOnly, async (request, { user, params }) =>
  Response.json({ reasonCode: await updateReasonCode(user.id, params.id!, await readJson(request)) }),
);
