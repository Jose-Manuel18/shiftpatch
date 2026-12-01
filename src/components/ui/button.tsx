import type { ButtonHTMLAttributes, Ref } from "react";

type Variant = "primary" | "secondary" | "danger" | "quiet";

const VARIANT_CLASS: Record<Variant, string> = {
  primary: "btn btn-primary",
  secondary: "btn",
  danger: "btn btn-danger",
  quiet: "btn btn-quiet",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  /** The action is running. The button keeps its label and width, and a click does nothing. */
  busy?: boolean;
  /** An icon-only button (the paging arrows). It needs an `aria-label`. */
  icon?: boolean;
  /** React 19 passes `ref` as a prop: it reaches the `<button>` through `rest` (the delete confirm moves focus with it). */
  ref?: Ref<HTMLButtonElement>;
};

/**
 * A button is not `disabled` to guess the server's answer (AGENTS.md rule 32 for claim, and the same everywhere). The one
 * exception is a form that has nothing to send yet: the credential form's button waits for a file and a date (owner,
 * 2026-11-30, task F21). While busy it says so with `aria-busy` and ignores clicks, so a second one cannot start a second request.
 */
export function Button({ variant = "secondary", busy = false, icon = false, className, onClick, type = "button", ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy || undefined}
      className={[VARIANT_CLASS[variant], icon ? "btn-icon" : "", className ?? ""].filter(Boolean).join(" ")}
      onClick={(event) => {
        if (busy) {
          // A busy submit button must not submit the form a second time either.
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    />
  );
}
