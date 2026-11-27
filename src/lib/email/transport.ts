/** What a transport is asked to send. Plain text only. */
export type EmailMessage = { to: string; toName: string; subject: string; body: string };

/** The answer of one send. `reason` is a short fixed word (it is stored and shown to the admin), never a provider's text. */
export type SendResult = { ok: true } | { ok: false; reason: string };

/**
 * The one sending interface (B8; README, "Email notifications"). A provider is one object that implements it, chosen in
 * `emailConfig` (`delivery.ts`) from the server's settings. No route and no screen knows which one is in use.
 *
 * `send` is only ever called after the action's answer has gone out (`after()`), never inside its transaction, and it must
 * answer within a short time. It never retries. Who the message goes to, and whether it goes at all, is decided before
 * (`planDelivery`): a transport only sends what it is given.
 */
export interface EmailTransport {
  /** False for the log-only transport: nothing leaves the system, every message stays held. */
  readonly sends: boolean;
  send(message: EmailMessage): Promise<SendResult>;
}

/** The transport when no sending service is configured: sends nothing, so each message stays in the log, held. */
export const logOnly: EmailTransport = { sends: false, send: async () => ({ ok: false, reason: "no-sending-service" }) };

type MailjetOptions = {
  apiKey: string;
  secretKey: string;
  /** The verified sender address. */
  from: string;
  /** Replaceable for tests. */
  fetch?: typeof fetch;
  /** Longest wait for Mailjet's answer. */
  timeoutMs?: number;
};

const MAILJET_URL = "https://api.mailjet.com/v3.1/send";
export const SEND_TIMEOUT_MS = 5_000;

/** Keeps a provider's error code as a short harmless word, or `rejected` when there is none. */
const codeWord = (code: unknown): string => {
  const word = typeof code === "string" ? code.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) : "";
  return word ? `rejected-${word}` : "rejected";
};

/**
 * Mailjet's Send API v3.1, called with `fetch` (no SDK). Basic auth with the API key and the secret key. A message went out
 * when the answer's `Messages[0].Status` is `success`. A failure is one of: `http-<status>` (401, 429, ...), `timeout`,
 * `network`, or `rejected` (Mailjet answered 200 but not `success`).
 */
export function mailjetTransport({ apiKey, secretKey, from, fetch: doFetch = fetch, timeoutMs = SEND_TIMEOUT_MS }: MailjetOptions): EmailTransport {
  const authorization = `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString("base64")}`;
  return {
    sends: true,
    async send(message) {
      let response: Response;
      try {
        response = await doFetch(MAILJET_URL, {
          method: "POST",
          headers: { authorization, "content-type": "application/json" },
          body: JSON.stringify({
            Messages: [{ From: { Email: from, Name: "ShiftPatch" }, To: [{ Email: message.to, Name: message.toName }], Subject: message.subject, TextPart: message.body }],
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        return { ok: false, reason: error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? "timeout" : "network" };
      }
      if (!response.ok) return { ok: false, reason: `http-${response.status}` };
      const answer: unknown = await response.json().catch(() => undefined);
      const first = typeof answer === "object" && answer !== null && "Messages" in answer && Array.isArray(answer.Messages) ? (answer.Messages[0] as unknown) : undefined;
      if (typeof first === "object" && first !== null && "Status" in first && first.Status === "success") return { ok: true };
      const errors = typeof first === "object" && first !== null && "Errors" in first && Array.isArray(first.Errors) ? (first.Errors[0] as unknown) : undefined;
      return { ok: false, reason: codeWord(typeof errors === "object" && errors !== null && "ErrorCode" in errors ? errors.ErrorCode : undefined) };
    },
  };
}
