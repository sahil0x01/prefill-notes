import { useState, type FormEvent } from "react";
import { api, errorMessage, type Me } from "../api";
import { vault, type NewAccount } from "../crypto/client";
import { AuthPage, Button, Field, FormError } from "../ui";

const MIN_PASSWORD = 10;

export function Signup({ onDone, goLogin }: { onDone: (me: Me) => void; goLogin: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<NewAccount | null>(null);

  async function makeKeys(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      // Keys are made here, in the browser; nothing is sent until the recovery key is saved.
      setAccount(await vault.createAccount(password));
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  async function create() {
    if (!account || busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await api.signup(email, account.authKey, account.kdf, account.keys));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      // The email is the only thing the server can reject; let them fix it.
      vault.lock();
      setAccount(null);
    }
  }

  if (account) {
    return <RecoveryStep recoveryKey={account.recoveryKey} email={email} busy={busy} error={error} onCreate={create} onBack={() => { vault.lock(); setAccount(null); }} />;
  }

  return (
    <AuthPage
      title="Create your account"
      subtitle="Free: 100 MB and every feature. Your notes are encrypted in your browser before they're saved."
      footer={
        <>
          Already have an account?{" "}
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              goLogin();
            }}
            className="font-medium text-ink underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink"
          >
            Log in
          </a>
        </>
      }
    >
      <form onSubmit={makeKeys} className="flex flex-col gap-4">
        <Field label="Email" type="email" name="email" autoComplete="username" inputMode="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field
          label="Password"
          type="password"
          name="new-password"
          autoComplete="new-password"
          required
          minLength={MIN_PASSWORD}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          hint={`${MIN_PASSWORD}+ characters. We can't reset it, because we never have it.`}
        />
        <Field label="Confirm password" type="password" name="confirm-password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div aria-live="polite">{error && <FormError>{error}</FormError>}</div>
        <Button type="submit" disabled={busy}>
          {busy ? "Making your keys…" : "Continue"}
        </Button>
      </form>
    </AuthPage>
  );
}

function RecoveryStep({
  recoveryKey,
  email,
  busy,
  error,
  onCreate,
  onBack,
}: {
  recoveryKey: string;
  email: string;
  busy: boolean;
  error: string | null;
  onCreate: () => void;
  onBack: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the key is on screen and can be downloaded */
    }
  }

  function download() {
    const text = `prefill Notes recovery key\nAccount: ${email}\n\n${recoveryKey}\n\nKeep this somewhere safe and private. If you forget your password, this key is the only way to get your notes back. prefill can't recover it for you.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "prefill-recovery-key.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AuthPage
      title="Save your recovery key"
      subtitle="If you forget your password, this key is the only way back into your notes. We can't recover it for you."
    >
      <div className="notch bg-hair p-[1px]">
        <p data-testid="recovery-key" className="notch select-all bg-side px-4 py-4 text-center font-mono text-[14px] leading-[1.9] tracking-[0.04em] break-words">
          {recoveryKey}
        </p>
      </div>
      <div className="mt-3 flex gap-3">
        <Button variant="plain" type="button" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button variant="plain" type="button" onClick={download}>
          Download
        </Button>
      </div>

      <label className="mt-6 flex cursor-pointer items-start gap-3 text-[14px] leading-[1.5]">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-[3px] size-4 shrink-0 accent-ink" />
        I've saved my recovery key somewhere safe.
      </label>

      <div aria-live="polite" className="mt-4">
        {error && <FormError>{error}</FormError>}
      </div>
      <div className="mt-4 flex flex-col gap-3">
        <Button type="button" disabled={!saved || busy} onClick={onCreate}>
          {busy ? "Creating…" : "Create account"}
        </Button>
        <button type="button" onClick={onBack} disabled={busy} className="text-[13.5px] text-muted underline decoration-hair decoration-2 underline-offset-4 hover:text-ink hover:decoration-ink">
          Back
        </button>
      </div>
    </AuthPage>
  );
}
