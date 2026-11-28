/** The words the server sends that get a color. Everything else is neutral. */
export type TagTone = "neutral" | "open" | "ok" | "warn" | "bad";

const TONE_CLASS: Record<TagTone, string> = {
  neutral: "tag",
  open: "tag tag-open",
  ok: "tag tag-ok",
  warn: "tag tag-warn",
  bad: "tag tag-bad",
};

/** The tone for a server word. Status is always the word, never only the color. */
export function toneFor(word: string): TagTone {
  if (word === "open") return "open";
  if (["filled", "approved", "sent", "ok"].includes(word)) return "ok";
  if (["pending", "held"].includes(word)) return "warn";
  if (["cancelled", "rejected", "expired", "denied", "failed"].includes(word)) return "bad";
  return "neutral";
}

/** A status word printed as the server sends it. Pass the word itself as children, and no `text-transform` touches it. */
export function Tag({ children, tone }: { children: string; tone?: TagTone }) {
  return <span className={TONE_CLASS[tone ?? toneFor(children)]}>{children}</span>;
}
