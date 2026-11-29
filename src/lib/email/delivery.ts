import { isReservedAddress } from "./address";
import { logOnly, mailjetTransport, type EmailMessage, type EmailTransport } from "./transport";

// What happens to each notification (B8): who it goes to, whether it goes at all, and what the log row says. Pure rules, no
// database and no network, so every case is tested alone. The rows are written by `notify.ts`, the send happens in `send.ts`.

/** At most this many emails reach the provider per UTC day, counted from the log, so a free plan's limit is never near. */
export const DAILY_SEND_CAP = 50;

/**
 * Of those, at most this many per UTC day may come from one nurse's or one agency's own actions (B17). Without it one account
 * could claim and cancel the same shift a few times and use up the day's sends for everybody. The admin's actions are not
 * under this share, only under the day's cap: reviewing credentials is the admin's work.
 */
export const DAILY_SEND_CAP_PER_PERSON = 10;

/** The log row's reason while a message waits for its send, after the response (`status` is `held` until it is sent). */
export const SENDING = "sending";

export type EmailConfig = {
  transport: EmailTransport;
  /** When set, every message goes to this one address instead of its recipient (a demo inbox). */
  demoInbox?: string;
};

/** Which mode is on, for the admin's one-line note. Never the demo inbox's address. */
export type EmailMode = "log-only" | "demo-inbox" | "live";

export const modeOf = (config: EmailConfig): EmailMode => (!config.transport.sends ? "log-only" : config.demoInbox ? "demo-inbox" : "live");

const looksLikeAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/**
 * The sending settings of this server, read from the environment (server only, never in git). Mailjet is used when all of
 * `MAILJET_API_KEY`, `MAILJET_SECRET_KEY` and `EMAIL_FROM` (the verified sender) are set. `EMAIL_DEMO_INBOX` redirects every
 * message to one address. Otherwise nothing is sent: the log-only transport. A demo inbox that is not an address, or is a
 * reserved one, is a mistake that could only lose mail, so it turns sending off.
 */
export function emailConfig(env: Record<string, string | undefined> = process.env): EmailConfig {
  const apiKey = env.MAILJET_API_KEY?.trim();
  const secretKey = env.MAILJET_SECRET_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !secretKey || !from) return { transport: logOnly };
  const demoInbox = env.EMAIL_DEMO_INBOX?.trim() || undefined;
  if (demoInbox && (!looksLikeAddress(demoInbox) || isReservedAddress(demoInbox))) return { transport: logOnly };
  return { transport: mailjetTransport({ apiKey, secretKey, from }), demoInbox };
}

/** Held, with why. Or: to be sent, as this message, once the response is out. */
export type Plan =
  | { status: "held"; reason: "no-sending-service" | "reserved-address" | "daily-cap" | "person-daily-cap" }
  | { status: "sending"; message: EmailMessage; demo: boolean };

/**
 * Decides one message. `slotsLeft` is how many sends today's cap still allows, `personSlotsLeft` how many the share of the
 * person whose action caused it still allows (no limit when left out).
 *  - No service: held (`reserved-address` when the address could never receive mail, else `no-sending-service`).
 *  - A reserved address is held and never sent to directly, whatever service is connected. With a demo inbox it is sent
 *    to the inbox instead, like every other message.
 *  - Past the daily cap: held, `daily-cap`. Past that person's share of it: held, `person-daily-cap`.
 *  - With a demo inbox the subject starts `[demo]` and the body starts with a line naming who it was meant for.
 */
export function planDelivery(message: EmailMessage, config: EmailConfig, slotsLeft: number, personSlotsLeft = Infinity): Plan {
  const reserved = isReservedAddress(message.to);
  if (!config.transport.sends) return { status: "held", reason: reserved ? "reserved-address" : "no-sending-service" };
  if (reserved && !config.demoInbox) return { status: "held", reason: "reserved-address" };
  if (slotsLeft <= 0) return { status: "held", reason: "daily-cap" };
  if (personSlotsLeft <= 0) return { status: "held", reason: "person-daily-cap" };
  if (!config.demoInbox) return { status: "sending", message, demo: false };
  return {
    status: "sending",
    demo: true,
    message: {
      to: config.demoInbox,
      toName: "ShiftPatch demo inbox",
      subject: `[demo] ${message.subject}`,
      body: `This demo email was meant for ${message.toName} <${message.to}>.\n\n${message.body}`,
    },
  };
}

/** The log row after a send: `sent` (reason `demo-inbox` when it went to the demo inbox), or `failed` with the short reason. */
export async function sendPlanned(plan: Extract<Plan, { status: "sending" }>, transport: EmailTransport): Promise<{ status: "sent" | "failed"; reason: string | null }> {
  try {
    const result = await transport.send(plan.message);
    if (result.ok) return { status: "sent", reason: plan.demo ? "demo-inbox" : null };
    return { status: "failed", reason: result.reason };
  } catch {
    return { status: "failed", reason: "transport-error" };
  }
}
