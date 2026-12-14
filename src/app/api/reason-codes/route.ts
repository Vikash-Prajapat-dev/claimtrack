import { adminOnly, allRoles } from "@/lib/roles";
import { apiRoute, readJson } from "@/server/api";
import { createReasonCode, listReasonCodes } from "@/server/reason-codes";

export const GET = apiRoute(allRoles, async () => Response.json({ reasonCodes: await listReasonCodes() }));

export const POST = apiRoute(adminOnly, async (request, { user }) =>
  Response.json({ reasonCode: await createReasonCode(user.id, await readJson(request)) }, { status: 201 }),
);
