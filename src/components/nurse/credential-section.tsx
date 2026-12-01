"use client";

// The Credential section: the upload form, then this nurse's credentials with the review status of each (DESIGN.md "Nurse",
// section 3). The form uploads two ways, and never twice for one answer:
//  - by itself, 600 ms after the last change, once a file and a full date are both set (the spec gives test IDs to the
//    two inputs and none to a button, so a check may fill only those two);
//  - by the button or Enter, at once, with whatever is in the fields.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client/api";
import { fetchList } from "@/lib/client/fetch-list";
import { localToday } from "@/lib/client/date-window";
import { recordHref } from "@/lib/client/links";
import { toApiQuery, type ListConfig } from "@/lib/client/list-state";
import {
  AUTO_UPLOAD_MS,
  UPLOAD_HINT,
  fileProblem,
  shouldAutoUpload,
  uploadKey,
  uploadingHint,
} from "@/lib/client/nurse";
import { formatInstant } from "@/lib/client/shift-time";
import type { Credential } from "@/lib/client/types";
import { useAction, useBanner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { BarSpacer, CountText, ListBar, Pager } from "@/components/list/list-bar";
import { ListBody, SkeletonRows } from "@/components/list/list-body";
import { Section } from "@/components/list/section";
import { useListData, useListUrl } from "@/components/list/use-list";
import { DateWindowControl, WindowCount, useRecordsWindow } from "@/components/list/date-window";
import { useClampPage } from "@/components/list/use-clamp-page";
import { useMarked, usePageSync } from "@/components/list/sync";
import { ScrollX } from "@/components/list/scroll-x";

export const CREDS_LIST: ListConfig = { prefix: "creds", defaultRows: 10 };

const FILE_FIELD_ERROR_ID = "credential-file-note";

export function CredentialSection() {
  const { state, href, go } = useListUrl(CREDS_LIST);
  const { tick, mark, refreshAll } = usePageSync();

  const dates = useRecordsWindow("creds");
  const windowKey = JSON.stringify(dates.query);
  const query = useMemo(() => ({ ...toApiQuery(state, CREDS_LIST), ...(JSON.parse(windowKey) as Record<string, string>) }), [state, windowKey]);
  const queryKey = JSON.stringify(query);
  const list = useListData<Credential>({ queryKey, refreshKey: tick, load: (signal) => fetchList<Credential>("/api/credentials", "credentials", query, signal) });
  useClampPage(list, state, go);
  const marked = useMarked(list.rows.map((credential) => credential.id));

  return (
    <Section id="credential" title="Credential" hint="An admin reviews each upload. A new upload replaces one still waiting for review.">
      <CredentialForm
        onUploaded={(credential) => {
          mark(credential.id);
          // The new upload is the newest row, so the list goes back to its first page to show it.
          if (state.page > 1) go({ page: 1 }, { replace: true });
          refreshAll();
        }}
      />
      <ListBar label="Credentials" filters={Number(dates.on)}>
        <DateWindowControl prefix="creds" kind="records" label="your credentials, by upload date" window={dates.window} go={dates.go} />
        <BarSpacer />
        <CountText state={state} shown={list.rows.length} total={list.total} suffix={<WindowCount range={dates.range} />} />
        <Pager state={state} total={list.total} label="credentials" href={(page) => href({ page })} onRows={(rows) => go({ rows })} />
      </ListBar>
      <ListBody
        data={list}
        subject="credentials"
        noun="credentials"
        q=""
        filtered={false}
        dated={dates.dated}
        empty={{ title: "No credential on record.", text: "Upload your license above. An admin reviews it before you can claim." }}
        skeleton={<SkeletonRows widths={[10, 6, 4]} />}
        onClearSearch={() => undefined}
        onRetry={list.reload}
      >
        <ScrollX>
          <table className="tt tt-fit">
            <thead>
              <tr>
                <th scope="col">Credential</th>
                <th scope="col">Expires</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((credential) => (
                <CredentialRow key={credential.id} credential={credential} marked={marked.has(credential.id)} />
              ))}
            </tbody>
          </table>
        </ScrollX>
      </ListBody>
    </Section>
  );
}

function CredentialRow({ credential, marked }: { credential: Credential; marked: boolean }) {
  // The date has passed on this device's calendar. The server judges a claim on the day of the shift, so this is information.
  const expired = credential.expiresOn < localToday();
  return (
    <tr className={marked ? "is-new" : undefined}>
      {/* The id is the credential's name and the way to its own page. Its file and when it went up sit under it, so the list fits half a page. */}
      <td>
        <Link className="m" href={recordHref("credential", credential.id)}>
          {credential.id}
        </Link>
        <span className="sub">
          {credential.hasFile ? (
            <a href={`/api/credentials/${credential.id}/file`} target="_blank" rel="noopener">
              {credential.fileName ?? "File"}
            </a>
          ) : (
            "No file (seed data)"
          )}
          , uploaded <span className="mono">{formatInstant(credential.createdAt)}</span>
        </span>
      </td>
      {/* The date never breaks. The tag may drop under it where the table is narrow, so the file's name keeps its room. */}
      <td className="strong">
        <span className="m">{credential.expiresOn}</span> {expired && <Tag tone="bad">expired</Tag>}
      </td>
      <td>
        <Tag>{credential.status}</Tag>
      </td>
    </tr>
  );
}

type Pair = { file: File | undefined; date: string };

function CredentialForm({ onUploaded }: { onUploaded: (credential: Credential) => void }) {
  const { run, busy } = useAction();
  const { clear, error } = useBanner();
  const [pair, setPair] = useState<Pair>({ file: undefined, date: "" });
  const [fileError, setFileError] = useState<string | undefined>();
  const [uploading, setUploading] = useState<string | undefined>();
  const fileInput = useRef<HTMLInputElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  /** The last pair that was sent, by either way. Cleared when the fields clear after a success. */
  const lastSent = useRef<string | undefined>(undefined);
  const latest = useRef(pair);
  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    latest.current = pair;
    onUploadedRef.current = onUploaded;
  });

  /** Sends whatever the fields hold now. The button, Enter and the 600 ms wait all end here. */
  async function send() {
    const { file, date } = latest.current;
    if (!file || date === "" || sending.current) return;
    sending.current = true;
    lastSent.current = uploadKey(file, date);
    try {
      // Checked in the browser first, so a file the server would refuse never travels. The words are the server's own.
      const problem = fileProblem(file);
      if (problem) {
        setFileError(problem);
        clear();
        error(problem);
        return;
      }
      setUploading(file.name);
      const form = new FormData();
      form.append("file", file);
      form.append("expiresOn", date);
      const uploaded = await run(() => api.post<Credential>("/api/credentials", form), "Credential uploaded");
      if (uploaded) {
        // Both fields clear, so nothing sends again. A refusal keeps them so the person can change one.
        if (fileInput.current) fileInput.current.value = "";
        if (dateInput.current) dateInput.current.value = "";
        lastSent.current = undefined;
        setPair({ file: undefined, date: "" });
        setFileError(undefined);
        onUploadedRef.current(uploaded.data);
      }
    } finally {
      setUploading(undefined);
      sending.current = false;
    }
  }

  // The wait: 600 ms after the last change to either field. Any change starts it again, and the button or a running request ends it.
  useEffect(() => {
    if (!shouldAutoUpload({ file: pair.file, date: pair.date, lastSentKey: lastSent.current, busy })) return;
    const timer = window.setTimeout(() => void send(), AUTO_UPLOAD_MS);
    return () => window.clearTimeout(timer);
    // `send` reads the fields through a ref, so it needs no place in this list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pair, busy]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  return (
    <form className="panel" onSubmit={submit}>
      <div className="upload">
        <div className="field">
          <label htmlFor="credential-file">License or credential file</label>
          <input
            ref={fileInput}
            id="credential-file"
            className="input"
            type="file"
            name="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            required
            data-testid="credential-upload-input"
            aria-describedby={FILE_FIELD_ERROR_ID}
            aria-invalid={fileError ? true : undefined}
            onChange={(event) => {
              const file = event.target.files?.[0];
              setPair((current) => ({ ...current, file }));
              setFileError(file ? fileProblem(file) : undefined);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="credential-expires">Expiry date</label>
          <input
            ref={dateInput}
            id="credential-expires"
            className="input mono"
            type="date"
            name="expiresOn"
            required
            data-testid="credential-expiry-date-input"
            onChange={(event) => setPair((current) => ({ ...current, date: event.target.value }))}
          />
        </div>
        <Button variant="primary" type="submit" busy={busy}>
          Upload credential
        </Button>
      </div>
      <p id={FILE_FIELD_ERROR_ID} className={fileError ? "field-error" : "field-hint"} role={fileError ? "alert" : undefined}>
        {fileError ?? (uploading ? uploadingHint(uploading) : UPLOAD_HINT)}
      </p>
    </form>
  );
}
