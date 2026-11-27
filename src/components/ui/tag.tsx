import type { ReactNode } from "react";

/** The words the server sends that get a color. Everything else is neutral. */
export type TagTone = "neutral" | "open" | "ok" | "bad";

const TONE_CLASS: Record<TagTone, string> = { neutral: "tag", open: "tag tag-open", ok: "tag tag-ok", bad: "tag tag-bad" };

/** The tone for a server word, from DESIGN.md "Chips". Status is always the word, never only the color. */
export function toneFor(word: string): TagTone {
  if (word === "open") return "open";
  if (word === "approved") return "ok";
  if (["cancelled", "rejected", "expired", "denied"].includes(word)) return "bad";
  return "neutral";
}

/** A status word printed as the server sends it. Pass the word itself as children, and no `text-transform` touches it. */
export function Tag({ children, tone }: { children: string; tone?: TagTone }) {
  return <span className={TONE_CLASS[tone ?? toneFor(children)]}>{children}</span>;
}

export const Badge = ({ children, ...rest }: { children: ReactNode } & React.HTMLAttributes<HTMLSpanElement>) => (
  <span {...rest} className="badge">
    {children}
  </span>
);
