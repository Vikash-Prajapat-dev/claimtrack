import { claimReaders, deskOnly } from "@/lib/roles";
import { apiRoute, json, readJson } from "@/server/api";
import { attachDocument, markDocument, MAX_FILE_BYTES, readDocument } from "@/server/documents";
import { AppError } from "@/server/errors";

export const GET = apiRoute(claimReaders, async (_request, { user, params }) => {
  const { bytes, mime, filename } = await readDocument(user.id, params.id!, params.itemId!);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `inline; filename="${filename}"`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    },
  });
});

// JSON {"received": true} marks the item; a multipart "file" field uploads it.
export const PATCH = apiRoute(deskOnly, async (request, { user, params }) => {
  const upload = request.headers.get("content-type")?.startsWith("multipart/form-data");
  // Refused before it is read into memory. The margin is for the multipart wrapping.
  if (upload && Number(request.headers.get("content-length")) > MAX_FILE_BYTES + 100_000) {
    throw new AppError("BAD_FILE", "Send a PDF, JPG or PNG of up to 5 MB", "file");
  }
  const item = upload
    ? await attachDocument(user.id, params.id!, params.itemId!, (await request.formData()).get("file"))
    : await markDocument(user.id, params.id!, params.itemId!, await readJson(request));
  return json({ item: { id: item.id, name: item.name, received: item.received, hasFile: Boolean(item.fileUrl) } });
});
