import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string; "data-testid"?: string }) {
  return (
    <div className={cx("rounded-3xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(43,37,34,0.04)]", className)} {...rest}>
      {children}
    </div>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" };

export function buttonClass(variant: ButtonProps["variant"] = "primary", extra?: string): string {
  return cx(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary" && "bg-accent text-accent-contrast hover:brightness-95",
    variant === "secondary" && "border border-line bg-surface text-foreground hover:bg-accent-soft",
    variant === "ghost" && "text-foreground hover:bg-accent-soft",
    variant === "danger" && "border border-danger/30 bg-surface text-danger hover:bg-danger/5",
    extra,
  );
}

export function Button({ variant, className, ...props }: ButtonProps) {
  return <button className={buttonClass(variant, className)} {...props} />;
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? (
        <span className="block text-sm text-danger" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span className="block text-sm text-muted">{hint}</span>
      ) : null}
    </label>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "block min-h-11 w-full rounded-2xl border border-line bg-surface px-4 text-base outline-none",
        "focus:border-accent focus:ring-2 focus:ring-accent/20",
        className,
      )}
      {...props}
    />
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "danger" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-accent-soft text-foreground",
        tone === "ok" && "bg-ok/10 text-ok",
        tone === "warn" && "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-300",
        tone === "danger" && "bg-danger/10 text-danger",
      )}
    >
      {children}
    </span>
  );
}

export function Alert({ children, tone = "danger" }: { children: ReactNode; tone?: "danger" | "ok" }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={cx(
        "rounded-2xl px-4 py-3 text-sm",
        tone === "danger" ? "bg-danger/10 text-danger" : "bg-ok/10 text-ok",
      )}
    >
      {children}
    </p>
  );
}
