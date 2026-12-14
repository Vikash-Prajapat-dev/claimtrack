import { billingOnly } from "@/lib/roles";
import { apiRoute, json, readJson } from "@/server/api";
import { addPayment } from "@/server/claims";

export const POST = apiRoute(billingOnly, async (request, { user, params }) =>
  json(await addPayment(user.id, params.id!, await readJson(request)), 201),
);
