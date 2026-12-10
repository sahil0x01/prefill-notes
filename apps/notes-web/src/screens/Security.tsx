import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorMessage, type Me } from "../api";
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
        <h1 className="text-[28px] font-semibold tracking-tight">Security</h1>
        <p className="mt-2 text-[15px] text-muted">{me.user.email}</p>
        <div className="mt-10 flex max-w-[560px] flex-col gap-8">
          <ChangePassword me={me} onChanged={onChanged} />
          <RecoveryKey me={me} onChanged={onChanged} />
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
