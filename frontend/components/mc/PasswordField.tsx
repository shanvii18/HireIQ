"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string; hint?: string };

/** Password input with an eye button to show or hide what was typed. */
export default function PasswordField({ label, hint, className, disabled, ...rest }: Props) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="label">
          {label}
        </label>
        {hint && <span className="font-mono text-[10px] text-faint">{hint}</span>}
      </div>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          disabled={disabled}
          // Room on the right for the eye button.
          className="h-11 w-full border border-line bg-bg py-0 pl-3 pr-12 text-sm text-ink placeholder:text-faint transition-colors hover:border-line-strong focus:border-accent focus:outline-none disabled:opacity-60"
          {...rest}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          className={cn(
            "absolute inset-y-0 right-0 flex w-11 items-center justify-center text-dim transition-colors hover:text-accent focus-visible:text-accent focus-visible:outline-none disabled:opacity-60",
            visible && "text-accent",
          )}
        >
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
    </div>
  );
}
