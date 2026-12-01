"use client";

// The admin's credential preview (task F22, asked by the owner 2026-11-30). The admin sees the file on the page, next to the facts
// that matter for the decision (whose it is, when it expires), and approves or rejects it from the same place. Two forms:
//  - `CredentialPreviewButton`: "Preview" on a row of the Credentials list. It opens a native modal `<dialog>`, so the page behind it
//    is inert, Escape closes it, and focus goes back to the button.
//  - `CredentialFileView`: the file alone, shown in the dialog and inline on the credential's own page.
// The file is fetched with the session cookie and shown from a `blob:` copy (see `lib/client/credential-file.ts` and README,
// "Security headers"). The download link stays everywhere, for a phone that cannot show a PDF in a frame.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { canReview } from "@/lib/client/admin";
import { credentialFileUrl, fetchCredentialPreview, type FilePreview } from "@/lib/client/credential-file";
import { localToday } from "@/lib/client/date-window";
import type { Credential } from "@/lib/client/types";
import { Button } from "@/components/ui/button";
import { CloseIcon, DownloadIcon } from "@/components/ui/icons";
import { Tag } from "@/components/ui/tag";
import { ReviewButtons } from "./review-buttons";

type Loaded = { state: "loading" } | { state: "done"; preview: FilePreview; url?: string };

/** Fetches the file once per id, and frees the `blob:` copy when the view goes away. */
function useCredentialFile(id: string): Loaded {
  const [loaded, setLoaded] = useState<{ id: string; value: Loaded }>({ id, value: { state: "loading" } });
  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    fetchCredentialPreview(id, controller.signal).then(
      (preview) => {
        if (preview.ok) url = URL.createObjectURL(preview.blob);
        setLoaded({ id, value: { state: "done", preview, url } });
      },
      () => undefined, // Aborted: this view is gone.
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  // A new id shows "Loading" at once, never the last file.
  return loaded.id === id ? loaded.value : { state: "loading" };
}

/** The file itself: a PDF in a frame, an image as an image, or why it cannot be shown. */
export function CredentialFileView({ credential }: { credential: Pick<Credential, "id" | "fileName" | "nurseName"> }) {
  const loaded = useCredentialFile(credential.id);
  const name = credential.fileName ?? "Credential file";
  const label = `${name}, ${credential.id}, ${credential.nurseName}`;

  if (loaded.state === "loading") {
    return (
      <div className="file-view is-empty" aria-busy="true">
        <p className="muted">Loading the file…</p>
      </div>
    );
  }
  const { preview, url } = loaded;
  if (!preview.ok || !url) {
    return (
      <div className="file-view is-empty">
        <p role="alert">{preview.ok ? "Could not show the file." : preview.message}</p>
      </div>
    );
  }
  return (
    <div className="file-view" data-kind={preview.kind}>
      {preview.kind === "pdf" ? (
        <iframe src={url} title={label} />
      ) : (
        // A `blob:` copy of the nurse's own scan: Next's image optimizer has nothing to do with it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} />
      )}
    </div>
  );
}

/** "Download": the file route as it always was, so the file can be saved or opened in the browser's own viewer. */
export function DownloadFileLink({ id, className = "btn" }: { id: string; className?: string }) {
  return (
    <a className={className} href={credentialFileUrl(id)} target="_blank" rel="noopener">
      <DownloadIcon />
      Download
    </a>
  );
}

/** "Preview" on a row: opens the file in a dialog, with Approve and Reject beside it while the credential waits for review. */
export function CredentialPreviewButton({ credential, onReviewed }: { credential: Credential; onReviewed: (id: string, ok: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  // Back to the button that opened it, so a keyboard user keeps their place in the list. It waits until the dialog is gone:
  // while a modal dialog is open the page behind it is inert and cannot take focus.
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    opener.current?.focus();
  }, [open]);

  function close() {
    returnFocus.current = true;
    setOpen(false);
  }

  return (
    <>
      <Button ref={opener} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Preview ${credential.id}, ${credential.nurseName}`}>
        Preview
      </Button>
      {/* In the body, not in the row: a table cell's alignment and type must not reach the dialog. */}
      {open &&
        createPortal(
          <PreviewDialog
            credential={credential}
            onClose={close}
            onReviewed={(id, ok) => {
              // The banner under the top bar carries the answer, so the dialog gets out of its way.
              setOpen(false);
              onReviewed(id, ok);
            }}
          />,
          document.body,
        )}
    </>
  );
}

function PreviewDialog({ credential, onClose, onReviewed }: { credential: Credential; onClose: () => void; onReviewed: (id: string, ok: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    // Escape fires `cancel`: closing through React keeps one source of truth for "open".
    const cancelled = (event: Event) => {
      event.preventDefault();
      closeRef.current();
    };
    node.addEventListener("cancel", cancelled);
    return () => {
      node.removeEventListener("cancel", cancelled);
      if (node.open) node.close();
    };
  }, []);

  const expired = credential.expiresOn < localToday();
  const titleId = `preview-${credential.id}-title`;

  return (
    <dialog
      ref={dialog}
      className="preview"
      aria-labelledby={titleId}
      onClick={(event) => {
        // A click on the backdrop (the dialog element itself, outside its box) closes it.
        if (event.target === dialog.current) onClose();
      }}
    >
      <header className="preview-head">
        <div className="preview-title">
          <h2 id={titleId}>{credential.fileName ?? "Credential file"}</h2>
          <p className="sub">
            {credential.nurseName} · <span className="mono">{credential.nurseId}</span> · <span className="mono">{credential.id}</span>
          </p>
        </div>
        <button type="button" className="preview-close" aria-label="Close preview" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>
      <dl className="preview-facts">
        <div>
          <dt>Expires</dt>
          <dd>
            <span className="m strong">{credential.expiresOn}</span> {expired && <Tag tone="bad">expired</Tag>}
          </dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>
            <Tag>{credential.status}</Tag>
          </dd>
        </div>
      </dl>
      <CredentialFileView credential={credential} />
      <footer className="preview-foot">
        <DownloadFileLink id={credential.id} />
        <span className="preview-spacer" />
        {canReview(credential) && <ReviewButtons id={credential.id} nurse={credential.nurseName} onDone={onReviewed} />}
      </footer>
    </dialog>
  );
}
