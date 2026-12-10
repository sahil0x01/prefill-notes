import { useState, type FormEvent, type ReactNode } from "react";
import { useEffect } from "react";
import { api, errorMessage, type Billing, type Me } from "../api";
import { formatBytes, formatPrice } from "../format";
import { vault, type RecoveryKeyChange } from "../crypto/client";
import { Button, Card, Field, FormError, Logo } from "../ui";
import { RecoveryStep } from "./RecoveryStep";

const MIN_PASSWORD = 10;

function Notice({ children }: { children: ReactNode }) {
  return <p role="status" className="border-l-2 border-ink py-0.5 pl-3 text-[13.5px] leading-[1.5]">{children}</p>;
}

/** Password and recovery key. Both ask for the current password again. */
export function Security({ me, onBack, onChanged }: { me: Me; onBack: () => void; onChanged: (me: Me) => void }) {
  return (
    <div className="enter-fade min-h-dvh">
      <header className="border-b border-hair">
        <div className="mx-auto flex h-14 max-w-[880px] items-center justify-between gap-4 px-5">
          <Logo />
          <button onClick={onBack} className="text-[13px] font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
            Back to notes
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-[880px] px-5 py-12">
        <h1 className="text-[28px] font-semibold tracking-tight">Account</h1>
        <p className="mt-2 text-[15px] text-muted">{me.user.email}</p>
        <div className="mt-10 flex max-w-[560px] flex-col gap-8">
          <PlanCard me={me} />
          <ChangePassword me={me} onChanged={onChanged} />
          <RecoveryKey me={me} onChanged={onChanged} />
          <DeleteAccount me={me} />
        </div>
      </main>
    </div>
  );
}

function ChangePassword({ me, onChanged }: { me: Me; onChanged: (me: Me) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setDone(false);
    if (next.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (next !== confirm) return setError("The new passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      const change = await vault.changePassword(current, me.kdf, me.keys.wrapped_account_key, next);
      if (!change) {
        setError("Your current password is wrong.");
      } else {
        await api.changePassword(change);
        const latest = await api.me();
        if (latest) onChanged(latest);
        setCurrent("");
        setNext("");
        setConfirm("");
        setDone(true);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4 p-6">
        <h2 className="text-[17px] font-semibold">Change password</h2>
        <p className="text-[13.5px] leading-[1.55] text-muted">Your notes aren't re-encrypted, and your recovery key keeps working. Other devices are logged out.</p>
        <input type="text" name="email" autoComplete="username" value={me.user.email} readOnly hidden />
        <Field label="Current password" type="password" name="current-password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label="New password" type="password" name="new-password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={next} onChange={(e) => setNext(e.target.value)} hint={`${MIN_PASSWORD}+ characters.`} />
        <Field label="Confirm new password" type="password" name="confirm-password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div aria-live="polite">
          {error && <FormError>{error}</FormError>}
          {done && <Notice>Password changed. Other devices have been logged out.</Notice>}
        </div>
        <Button type="submit" busy={busy}>
          {busy ? "Changing…" : "Change password"}
        </Button>
      </form>
    </Card>
  );
}

function RecoveryKey({ me, onChanged }: { me: Me; onChanged: (me: Me) => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<RecoveryKeyChange | null>(null);
  const [done, setDone] = useState(false);

  async function make(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const change = await vault.newRecoveryKey(password, me.kdf, me.keys.wrapped_account_key);
      if (change) setPending(change);
      else setError("Your password is wrong.");
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function save() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.rotateRecoveryKey(pending);
      const latest = await api.me();
      if (latest) onChanged(latest);
      setPending(null);
      setPassword("");
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  if (pending) {
    return (
      <RecoveryStep
        title="Save your new recovery key"
        subtitle="Your old recovery key stops working as soon as you continue."
        recoveryKey={pending.recoveryKey}
        email={me.user.email}
        actionLabel="Use this recovery key"
        busyLabel="Saving…"
        busy={busy}
        error={error}
        onConfirm={save}
        onBack={() => setPending(null)}
      />
    );
  }

  return (
    <Card>
      <form onSubmit={make} className="flex flex-col gap-4 p-6">
        <h2 className="text-[17px] font-semibold">Recovery key</h2>
        {me.user.recovery_key_set ? (
          <p className="text-[13.5px] leading-[1.55] text-muted">Lost your recovery key, or think someone saw it? Make a new one. The old one stops working.</p>
        ) : (
          <p className="border-l-2 border-ink py-0.5 pl-3 text-[13.5px] leading-[1.55]">You don't have a working recovery key yet. Without one, a forgotten password means your notes can't be opened. Make one now.</p>
        )}
        <Field label="Your password" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <div aria-live="polite">
          {error && <FormError>{error}</FormError>}
          {done && <Notice>New recovery key saved. The old one no longer works.</Notice>}
        </div>
        <Button type="submit" variant="plain" busy={busy}>
          {busy ? "Checking…" : "Make a new recovery key"}
        </Button>
      </form>
    </Card>
  );
}

/** Plan, storage and upgrading. Payment happens on the payment provider's page; no card detail touches this app. */
function PlanCard({ me }: { me: Me }) {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [interval, setInterval] = useState<"month" | "year">("year");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { storage_used_bytes: used, storage_limit_bytes: limit } = me.plan;
  const full = used >= limit;

  useEffect(() => {
    api.billing().then(setBilling, () => setBilling(null));
  }, [me.plan.id]);

  async function go(key: string, start: () => Promise<{ url: string }>) {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      location.assign((await start()).url);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  const here = billing?.plans.find((p) => p.id === me.plan.id);
  const upgrades = billing?.plans.filter((p) => p.price_monthly_cents > 0 && p.storage_limit_bytes > limit) ?? [];
  const cur = billing?.current;
  return (
    <Card>
      <div className="flex flex-col gap-4 p-6">
        <h2 className="text-[17px] font-semibold">Plan and storage</h2>
        <p className="text-[14px]">
          <span className="font-medium">{me.plan.name}</span> · {formatBytes(used)} of {formatBytes(limit)} used
        </p>
        <div role="meter" aria-label="Storage used" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used} className="flex gap-[2px]">
          {Array.from({ length: 20 }, (_, i) => (
            <span key={i} className={`h-2 flex-1 ${used > 0 && i < Math.max(1, Math.round((used / limit) * 20)) ? "bg-ink" : "bg-hair"}`} />
          ))}
        </div>
        {full && <Notice>You're out of storage. You can still read, export and delete everything. To add more, free some space or upgrade.</Notice>}
        {!full && used / limit >= 0.9 && <Notice>You've used over 90% of your storage.</Notice>}
        {cur?.renews_at && (
          <p className="text-[13.5px] text-muted">
            {cur.cancels ? "Ends" : "Renews"} on {new Date(cur.renews_at).toLocaleDateString(undefined, { dateStyle: "long" })}
            {cur.interval ? ` · billed ${cur.interval === "year" ? "yearly" : "monthly"}` : ""}
            {cur.status === "past_due" ? " · your last payment failed, update your card" : ""}
          </p>
        )}
        {billing && !billing.enabled && <p className="text-[13.5px] leading-[1.55] text-muted">Paid plans aren't open yet. Everything works on the free plan, and nothing is taken away when they open.</p>}
        {billing?.enabled && upgrades.length > 0 && (
          <>
            <div role="group" aria-label="Billing period" className="flex w-fit border border-ink text-[13px]">
              {(["year", "month"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={interval === v} onClick={() => setInterval(v)} className={`px-3 py-1.5 font-medium ${interval === v ? "bg-ink text-paper" : ""}`}>
                  {v === "year" ? "Yearly (2 months free)" : "Monthly"}
                </button>
              ))}
            </div>
            <ul className="flex flex-col gap-3">
              {upgrades.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 border border-hair p-3.5">
                  <span>
                    <span className="block text-[15px] font-semibold">{p.name} · {formatBytes(p.storage_limit_bytes)}</span>
                    <span className="block font-mono text-[12px] text-muted">
                      {interval === "year" ? `${formatPrice(p.price_yearly_cents)} / year` : `${formatPrice(p.price_monthly_cents)} / month`}
                    </span>
                  </span>
                  {cur?.subscribed ? (
                    <Button type="button" variant="plain" busy={busy === "portal"} onClick={() => go("portal", api.billingPortal)}>Change plan</Button>
                  ) : (
                    <Button type="button" busy={busy === p.id} onClick={() => go(p.id, () => api.checkout(p.id, interval))}>Upgrade</Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {cur?.can_manage && (
          <Button type="button" variant="plain" busy={busy === "portal"} onClick={() => go("portal", api.billingPortal)}>
            Manage billing, card and invoices
          </Button>
        )}
        {here && me.plan.id !== "free" && <p className="text-[12.5px] text-muted">Cancelling keeps your notes. Over the free limit you can read, export and delete, but not add.</p>}
        <div aria-live="polite">{error && <FormError>{error}</FormError>}</div>
      </div>
    </Card>
  );
}

/** Deleting the account removes every note on the server, and ends any paid plan. */
function DeleteAccount({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || typed !== "delete") return;
    setBusy(true);
    setError(null);
    try {
      const key = await vault.authKeyFor(password, me.kdf, me.keys.wrapped_account_key);
      if (!key) {
        setError("Your password is wrong.");
      } else {
        await api.deleteAccount(key);
        await vault.lock();
        localStorage.clear();
        location.assign("/signup");
        return;
      }
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4 p-6">
        <h2 className="text-[17px] font-semibold">Delete account</h2>
        <p className="text-[13.5px] leading-[1.55] text-muted">
          This deletes your account and every page on our server, and ends a paid plan. It can't be undone. Export your notes first if you want a copy.
        </p>
        {!open ? (
          <Button type="button" variant="plain" onClick={() => setOpen(true)}>Delete my account…</Button>
        ) : (
          <>
            <Field label="Your password" type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <Field label="Type delete to confirm" name="confirm" autoComplete="off" required value={typed} onChange={(e) => setTyped(e.target.value)} />
            <div aria-live="polite">{error && <FormError>{error}</FormError>}</div>
            <Button type="submit" busy={busy} disabled={typed !== "delete" || !password}>{busy ? "Deleting…" : "Delete everything"}</Button>
          </>
        )}
      </form>
    </Card>
  );
}
