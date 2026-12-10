import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <img src="/favicon.svg" alt="" width={20} height={20} className="[image-rendering:pixelated]" />
      <span className="text-[16px] font-semibold tracking-tight">prefill</span>
      <span className="font-mono text-[12px] text-muted">Notes</span>
    </span>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode };

export function Field({ label, hint, className = "", ...input }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">
        {label}
      </label>
      {/* 1px border drawn as a notched wrapper: it turns black on focus. */}
      <div className="notch bg-hair p-[1px] transition-colors duration-100 focus-within:bg-ink">
        <input
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...input}
          className="notch h-11 w-full bg-paper px-4 text-[15px] outline-none placeholder:text-muted/70 disabled:opacity-60"
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] leading-[1.5] text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Button({
  children,
  className = "",
  variant = "solid",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "solid" | "plain" }) {
  const look = variant === "solid" ? "bg-ink text-paper" : "bg-paper text-ink";
  return (
    <span className={`px-btn ${className}`}>
      <button
        {...rest}
        className={`notch h-11 w-full whitespace-nowrap px-5 text-[14px] font-medium disabled:cursor-not-allowed disabled:opacity-50 ${look}`}
      >
        {children}
      </button>
    </span>
  );
}

/** Outlined card with notched corners. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`notch bg-ink p-[1px] ${className}`}>
      <div className="notch bg-paper">{children}</div>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="border-l-2 border-ink py-0.5 pl-3 text-[13.5px] leading-[1.5]">
      {children}
    </p>
  );
}

/** Centered page for the signed-out screens. */
export function AuthPage({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <Card>
          <div className="p-7 sm:p-8">
            <h1 className="text-[24px] font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1.5 text-[14.5px] leading-[1.55] text-muted">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </div>
          <div aria-hidden className="dither-25 h-2 border-t border-hair" />
        </Card>
        {footer && <p className="mt-6 text-center text-[13.5px] text-muted">{footer}</p>}
      </div>
    </main>
  );
}
