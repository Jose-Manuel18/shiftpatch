import { useId, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "aria-describedby"> & {
  label: string;
  hint?: ReactNode;
  /** One line under the field, in red, linked with `aria-describedby`. The server's words still go in the banner. */
  error?: string;
  mono?: boolean;
  ref?: React.Ref<HTMLInputElement>;
};

/** A labelled input: the label is always visible, the placeholder only shows a format. `name` is the API's field name. */
export function Field({ label, hint, error, mono, className, ref, ...input }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        {...input}
        ref={ref}
        id={id}
        className={["input", mono ? "mono" : "", className ?? ""].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-describedby={note ? noteId : undefined}
      />
      {note && (
        <span id={noteId} className={error ? "field-error" : "field-hint"}>
          {note}
        </span>
      )}
    </div>
  );
}
