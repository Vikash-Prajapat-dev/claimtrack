import { adminOnly } from "@/lib/roles";
import { apiRoute, json } from "@/server/api";
import { exportPatient } from "@/server/patients";

export const GET = apiRoute(adminOnly, async (_request, { user, params }) => {
  const response = json({ patient: await exportPatient(user.id, params.id!) });
  response.headers.set("Content-Disposition", 'attachment; filename="patient-data.json"');
  return response;
});
