import { boardReaders } from "@/lib/roles";
import { apiRoute, json } from "@/server/api";
import { getBoard } from "@/server/board";

export const GET = apiRoute(boardReaders, async (request) =>
  json(await getBoard(new URL(request.url).searchParams.get("payerId") || undefined)),
);
