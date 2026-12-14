import { adminOnly, allRoles } from "@/lib/roles";
import { apiRoute, readJson } from "@/server/api";
import { createPayer, listPayers } from "@/server/payers";

export const GET = apiRoute(allRoles, async () => Response.json({ payers: await listPayers() }));

export const POST = apiRoute(adminOnly, async (request, { user }) =>
  Response.json({ payer: await createPayer(user.id, await readJson(request)) }, { status: 201 }),
);
