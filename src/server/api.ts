// Wrapper for JSON routes: role check, same-origin check, and one error shape.
import type { Role } from "@prisma/client";
import { AppError, toAppError } from "@/server/errors";
import { authorise, type CurrentUser } from "@/server/session";

interface ApiContext {
  user: CurrentUser;
  params: Record<string, string>;
}

/** Session cookies are sent automatically, so refuse writes that another site started. */
function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return; // Not a browser.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (URL.canParse(origin) && new URL(origin).host === host) return;
  throw new AppError("FORBIDDEN", "Cross-site requests are refused");
}

export function apiRoute(
  allowed: readonly Role[],
  handler: (request: Request, context: ApiContext) => Promise<Response>,
) {
  return async (request: Request, route: { params: Promise<Record<string, string>> }) => {
    try {
      if (request.method !== "GET") assertSameOrigin(request);
      const user = await authorise(allowed);
      const response = await handler(request, { user, params: await route.params });
      response.headers.set("Cache-Control", "no-store");
      return response;
    } catch (error) {
      const { code, message, status } = toAppError(error);
      return Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
    }
  };
}

/** Response.json cannot write BigInt, so money goes out as a string of paise. */
export function json(data: unknown, status = 200): Response {
  const body = JSON.stringify(data, (_key, value) => (typeof value === "bigint" ? value.toString() : value));
  return new Response(body, { status, headers: { "Content-Type": "application/json" } });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("INVALID_INPUT", "The request body must be JSON");
  }
}
