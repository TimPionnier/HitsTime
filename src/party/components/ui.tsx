import type { ButtonHTMLAttributes, InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" };

export function Button({ variant = "primary", className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex items-center justify-center gap-2 rounded-full px-5 py-3 font-bold transition-colors disabled:opacity-40",
        variant === "primary" ? "bg-accent text-ground" : "bg-raised text-white",
        className,
      )}
      {...props}
    />
  );
}

/** 16 px text at least: below that, iOS zooms the page when the field takes focus. */
export function TextInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      className={cn(
        "w-full min-w-0 rounded-xl bg-raised px-4 py-3 text-base font-semibold text-white outline-none ring-1 ring-muted/30 placeholder:font-normal placeholder:text-muted focus:ring-2 focus:ring-accent",
        className,
      )}
      {...props}
    />
  );
}

export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm font-semibold text-danger">
      {children}
    </p>
  );
}
