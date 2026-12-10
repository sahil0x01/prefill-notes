import type { Me } from "../api";
import { Card, Logo } from "../ui";

const MB = 1024 * 1024;

function formatBytes(n: number): string {
  if (n >= 1024 * MB) return `${+(n / (1024 * MB)).toFixed(1)} GB`;
  if (n >= MB) return `${+(n / MB).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

/** Storage as a segmented pixel bar. */
function StorageBar({ used, limit }: { used: number; limit: number }) {
  const SEGMENTS = 20;
  const filled = used <= 0 ? 0 : Math.max(1, Math.round((used / limit) * SEGMENTS));
  return (
    <div
      role="meter"
      aria-label="Storage used"
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-valuenow={used}
      aria-valuetext={`${formatBytes(used)} of ${formatBytes(limit)}`}
      className="flex gap-[3px]"
    >
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={`h-3 flex-1 ${i < filled ? "bg-ink" : "bg-hair"}`} />
      ))}
    </div>
  );
}

/** Placeholder for the real app: proves sign-in works and shows the plan. The notebooks UI comes next. */
export function Shell({ me, onLogout, onOpenSecurity }: { me: Me; onLogout: () => void; onOpenSecurity: () => void }) {
  const { plan } = me;
  return (
    <div className="min-h-dvh">
      <header className="border-b border-hair">
        <div className="mx-auto flex h-14 max-w-[880px] items-center justify-between gap-4 px-5">
          <Logo />
          <div className="flex items-center gap-4 text-[13px]">
            <span className="hidden text-muted sm:inline">{me.user.email}</span>
            <button onClick={onOpenSecurity} className="font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
              Security
            </button>
            <button onClick={onLogout} className="font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[880px] px-5 py-12">
        <h1 className="text-[28px] font-semibold tracking-tight">Your notes are locked to you</h1>
        <p className="mt-2 max-w-[560px] text-[15.5px] leading-[1.6] text-muted">
          You're signed in and your keys are open in this browser. Notebooks and pages arrive next.
        </p>

        {!me.user.recovery_key_set && (
          <p className="mt-8 max-w-[560px] border-l-2 border-ink py-0.5 pl-3 text-[14px] leading-[1.55]">
            You don't have a recovery key yet, so a forgotten password would lock you out.{" "}
            <button onClick={onOpenSecurity} className="font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
              Make one
            </button>
          </p>
        )}

        <Card className="mt-10 max-w-[560px]">
          <div className="p-6">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-[15px] font-semibold">{plan.name} plan</p>
              <p className="font-mono text-[12.5px] text-muted">
                {formatBytes(plan.storage_used_bytes)} of {formatBytes(plan.storage_limit_bytes)}
              </p>
            </div>
            <div className="mt-4">
              <StorageBar used={plan.storage_used_bytes} limit={plan.storage_limit_bytes} />
            </div>
            <p className="mt-4 text-[13.5px] leading-[1.55] text-muted">
              Every feature is included. More storage comes with a paid plan, which isn't open yet.
            </p>
          </div>
        </Card>
      </main>
    </div>
  );
}
