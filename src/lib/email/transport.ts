import { isReservedAddress } from "./address";

/** What a transport is asked to send. Plain text only. */
export type EmailMessage = { to: string; toName: string; subject: string; body: string };

/** What happened to one message. `reason` is a short fixed word, never an error text (it is stored and shown to the admin). */
export type Delivery =
  | { status: "held"; reason: "no-sending-service" | "reserved-address" }
  | { status: "sent" }
  | { status: "failed"; reason: "transport-error" };

/**
 * The one sending interface (B8, ESCALATION.md "Escalation 2"). Adding a real provider is one new transport that implements
 * this, chosen in `chooseTransport`, and two settings (`EMAIL_API_KEY`, `EMAIL_SENDER`). No route and no screen changes.
 *
 * `send` runs while the notified change's database transaction is still open, so a provider transport hands the message to
 * the provider and returns quickly. It should not retry or wait.
 */
export interface EmailTransport {
  send(message: EmailMessage): Promise<Delivery>;
}

/** The transport used when no sending service is configured: sends nothing, so the message stays in the log, held. */
export const logOnly: EmailTransport = { send: async () => ({ status: "held", reason: "no-sending-service" }) };

/**
 * The transport for this server's settings. With no service configured it is `logOnly`. When a provider is added:
 * `if (key && from) return providerTransport({ key, from });`
 */
export function chooseTransport(env: Record<string, string | undefined> = process.env): EmailTransport {
  const key = env.EMAIL_API_KEY;
  const from = env.EMAIL_SENDER;
  // No provider is built yet, so the two settings change nothing today.
  void key;
  void from;
  return logOnly;
}

/**
 * Decides what happens to one message. A reserved address is held and never reaches the transport, whatever service is
 * connected. A transport that throws gives `failed`, so a notification can never take the action it tells about down.
 */
export async function deliver(message: EmailMessage, transport: EmailTransport = chooseTransport()): Promise<Delivery> {
  if (isReservedAddress(message.to)) return { status: "held", reason: "reserved-address" };
  try {
    return await transport.send(message);
  } catch {
    return { status: "failed", reason: "transport-error" };
  }
}
