import { useId } from "react";
import { cn } from "@/lib/utils";

const control =
  "h-11 w-full border border-line bg-bg px-3 text-sm text-ink placeholder:text-faint transition-colors hover:border-line-strong focus:border-accent focus:outline-none disabled:opacity-60";

interface FieldShellProps {
  label: string;
  hint?: string;
  className?: string;
  children: (id: string) => React.ReactNode;
}

/** Mono label above, control below, optional hint on the right. */
function FieldShell({ label, hint, className, children }: FieldShellProps) {
  const id = useId();
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="label">
          {label}
        </label>
        {hint && <span className="font-mono text-[10px] text-faint">{hint}</span>}
      </div>
      {children(id)}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };

export function TextField({ label, hint, className, ...rest }: InputProps) {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      {(id) => <input id={id} className={cn(control, rest.type === "number" && "num")} {...rest} />}
    </FieldShell>
  );
}

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hint?: string;
  options: readonly { value: string; label: string }[];
};

export function SelectField({ label, hint, className, options, ...rest }: SelectProps) {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      {(id) => (
        <select id={id} className={cn(control, "appearance-none bg-bg")} {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </FieldShell>
  );
}

type TextAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string };

export function TextAreaField({ label, hint, className, ...rest }: TextAreaProps) {
  return (
    <FieldShell label={label} hint={hint} className={className}>
      {(id) => (
        <textarea
          id={id}
          className={cn(control, "h-auto min-h-40 resize-y py-3 font-mono text-[13px] leading-relaxed")}
          {...rest}
        />
      )}
    </FieldShell>
  );
}

/** Red error line used under forms. */
export function FormError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
      {children}
    </p>
  );
}
