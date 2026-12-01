// The admin's preview of a credential file (task F22). The file route sends the file as a download, so the preview fetches it with
// the session cookie and shows it from a `blob:` address on the page itself. No React in this file, so the rules are tested alone.
//
// The blob's type is never the server's text as it is: it is one of three fixed types, or there is no preview. So a file can only
// ever be shown as a PDF or an image, never as a page that could run script (the upload route already checks the bytes).

import { NETWORK_MESSAGE } from "./api";

export type PreviewKind = "pdf" | "image";

const PREVIEW_TYPES: Record<string, { kind: PreviewKind; type: string }> = {
  "application/pdf": { kind: "pdf", type: "application/pdf" },
  "image/png": { kind: "image", type: "image/png" },
  "image/jpeg": { kind: "image", type: "image/jpeg" },
};

/** How a file of this `Content-Type` is shown, or `undefined` when it cannot be shown here (it can still be downloaded). */
export function previewType(contentType: string | null): { kind: PreviewKind; type: string } | undefined {
  const base = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  return PREVIEW_TYPES[base];
}

export const NO_PREVIEW = "This file cannot be shown here. Download it to open it.";

export type FilePreview = { ok: true; kind: PreviewKind; blob: Blob } | { ok: false; message: string };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The credential file's address, the same one the download link uses. */
export const credentialFileUrl = (id: string) => `/api/credentials/${encodeURIComponent(id)}/file`;

/**
 * Fetches the file for the preview. A refusal is the server's own words (`{ "error": "..." }`), and no answer is the usual network
 * line. An abort is passed on, so a closed preview does not paint over a newer one.
 */
export async function fetchCredentialPreview(id: string, signal?: AbortSignal, doFetch: FetchLike = (input, init) => globalThis.fetch(input, init)): Promise<FilePreview> {
  let response: Response;
  try {
    response = await doFetch(credentialFileUrl(id), { credentials: "same-origin", signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, message: NETWORK_MESSAGE };
  }
  if (!response.ok) {
    let message = `Could not open the file (${response.status})`;
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string" && body.error !== "") message = body.error;
    } catch {
      // Not JSON: the fixed line stays.
    }
    return { ok: false, message };
  }
  const shown = previewType(response.headers.get("Content-Type"));
  if (!shown) return { ok: false, message: NO_PREVIEW };
  const bytes = await response.arrayBuffer();
  return { ok: true, kind: shown.kind, blob: new Blob([bytes], { type: shown.type }) };
}
