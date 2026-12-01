import { describe, expect, it } from "vitest";
import { NETWORK_MESSAGE } from "@/lib/client/api";
import { NO_PREVIEW, credentialFileUrl, fetchCredentialPreview, previewType } from "@/lib/client/credential-file";

// Task F22: the admin's credential preview. The page fetches the file and shows a `blob:` copy whose type it sets itself.

const answer = (body: BodyInit | null, init: ResponseInit) => async () => new Response(body, init);

describe("which files can be shown", () => {
  it("shows a PDF in a frame and a PNG or JPEG as an image", () => {
    expect(previewType("application/pdf")).toEqual({ kind: "pdf", type: "application/pdf" });
    expect(previewType("image/png")).toEqual({ kind: "image", type: "image/png" });
    expect(previewType("IMAGE/JPEG; charset=binary")).toEqual({ kind: "image", type: "image/jpeg" });
  });

  it("never shows anything that could run as a page", () => {
    for (const type of ["text/html", "image/svg+xml", "application/xhtml+xml", "text/plain", "", null]) {
      expect(previewType(type)).toBeUndefined();
    }
  });
});

describe("fetching the file for the preview", () => {
  it("asks the same private address the download link uses, with the session cookie", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    await fetchCredentialPreview("cred 5", undefined, async (input, init) => {
      calls.push([input, init]);
      return new Response("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
    });
    expect(calls[0]![0]).toBe("/api/credentials/cred%205/file");
    expect(calls[0]![1]?.credentials).toBe("same-origin");
    expect(credentialFileUrl("cred-5")).toBe("/api/credentials/cred-5/file");
  });

  it("gives a blob with the fixed type, never the server's text as it is", async () => {
    const preview = await fetchCredentialPreview("cred-5", undefined, answer("%PDF-1.4", { headers: { "Content-Type": "application/pdf; name=x" } }));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.kind).toBe("pdf");
    expect(preview.blob.type).toBe("application/pdf");
    expect(await preview.blob.text()).toBe("%PDF-1.4");
  });

  it("refuses to show a type it does not know", async () => {
    const preview = await fetchCredentialPreview("cred-5", undefined, answer("<script>", { headers: { "Content-Type": "text/html" } }));
    expect(preview).toEqual({ ok: false, message: NO_PREVIEW });
  });

  it("shows the server's own words when it refuses", async () => {
    const preview = await fetchCredentialPreview("cred-1", undefined, answer(JSON.stringify({ error: "Credential has no file" }), { status: 404, headers: { "Content-Type": "application/json" } }));
    expect(preview).toEqual({ ok: false, message: "Credential has no file" });
  });

  it("says the status when the refusal has no words", async () => {
    const preview = await fetchCredentialPreview("cred-1", undefined, answer("oops", { status: 502 }));
    expect(preview).toEqual({ ok: false, message: "Could not open the file (502)" });
  });

  it("gives the usual line when no answer came", async () => {
    const preview = await fetchCredentialPreview("cred-1", undefined, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(preview).toEqual({ ok: false, message: NETWORK_MESSAGE });
  });

  it("passes an abort on, so a closed preview paints nothing", async () => {
    const aborted = fetchCredentialPreview("cred-1", undefined, async () => {
      throw new DOMException("The operation was aborted.", "AbortError");
    });
    await expect(aborted).rejects.toMatchObject({ name: "AbortError" });
  });
});
