import { useId, useState, type FormEvent } from "react";
import { usePlan, type Plan } from "../plan";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done" }
  | { kind: "error"; message: string };

const ERRORS: Record<string, string> = {
  invalid_email: "That email doesn't look right.",
  rate_limited: "Too many tries. Wait a few minutes and try again.",
};

const PLANS: { value: Plan; label: string }[] = [
  { value: "hosted", label: "Hosted" },
  { value: "self-host", label: "Self-hosted" },
  { value: "undecided", label: "Not sure" },
];

export function WaitlistForm({ tone = "light" }: { tone?: "light" | "dark" }) {
  const id = useId();
  const [plan, setPlan] = usePlan();
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const dark = tone === "dark";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (status.kind === "sending") return;
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, plan, product: "notes", website }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && body.ok) {
        setStatus({ kind: "done" });
      } else {
        setStatus({
          kind: "error",
          message: ERRORS[body.error ?? ""] ?? "Something went wrong. Try again.",
        });
      }
    } catch {
      setStatus({ kind: "error", message: "Couldn't reach the server. Check your connection." });
    }
  }

  if (status.kind === "done") {
    return (
      <p
        role="status"
        className={`w-full max-w-[520px] border-l-2 py-1 pl-4 text-[15px] leading-[1.6] ${
          dark ? "border-paper text-paper" : "border-ink text-ink"
        }`}
      >
        You're on the list. We'll email {email.trim().toLowerCase()} when Notes opens.
      </p>
    );
  }

  const field = dark
    ? "bg-ink text-paper placeholder:text-paper/45"
    : "bg-paper text-ink placeholder:text-muted/70";

  return (
    <form onSubmit={submit} noValidate={false} className="w-full max-w-[520px]">
      <fieldset className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <legend className="sr-only">How do you want to run prefill?</legend>
        <span className={`text-[13px] ${dark ? "text-paper/60" : "text-muted"}`}>
          I'd want it
        </span>
        <div className={`notch-sm flex p-[1px] ${dark ? "bg-paper/40" : "bg-hair"}`}>
          {PLANS.map((p) => {
            const checked = plan === p.value;
            return (
              <label
                key={p.value}
                className={`notch-sm cursor-pointer select-none px-3 py-1 text-[13px] transition-colors duration-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-current ${
                  checked
                    ? dark
                      ? "bg-paper text-ink"
                      : "bg-ink text-paper"
                    : dark
                      ? "bg-ink text-paper/75 hover:text-paper"
                      : "bg-paper text-muted hover:text-ink"
                }`}
              >
                <input
                  type="radio"
                  name={`${id}-plan`}
                  value={p.value}
                  checked={checked}
                  onChange={() => setPlan(p.value)}
                  className="sr-only"
                />
                {p.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
        <label htmlFor={`${id}-email`} className="sr-only">
          Email address
        </label>
        <div className={`notch flex-1 p-[1px] ${dark ? "bg-paper" : "bg-ink"}`}>
          <input
            id={`${id}-email`}
            type="email"
            name="email"
            required
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (status.kind === "error") setStatus({ kind: "idle" });
            }}
            aria-invalid={status.kind === "error" || undefined}
            aria-describedby={`${id}-msg`}
            className={`notch h-11 w-full px-4 text-[15px] outline-none ${field}`}
          />
        </div>

        {/* Honeypot: invisible to people and screen readers. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              name="website"
            />
          </label>
        </div>

        <span className={`px-btn ${dark ? "on-ink" : ""}`}>
          <button
            type="submit"
            disabled={status.kind === "sending"}
            className={`notch h-11 w-full whitespace-nowrap px-5 text-[14px] font-medium sm:w-auto ${
              dark ? "bg-paper text-ink" : "bg-ink text-paper"
            } disabled:cursor-wait`}
          >
            {status.kind === "sending" ? (
              "Joining…"
            ) : (
              "Join the waitlist"
            )}
          </button>
        </span>
      </div>

      <p
        id={`${id}-msg`}
        aria-live="polite"
        className={`mt-3 min-h-5 text-[13px] ${
          status.kind === "error"
            ? dark
              ? "text-paper"
              : "text-ink"
            : dark
              ? "text-paper/55"
              : "text-muted"
        }`}
      >
        {status.kind === "error" ? (
          <>
            {status.message}
          </>
        ) : (
          "We only use your email to tell you when Notes opens."
        )}
      </p>
    </form>
  );
}
