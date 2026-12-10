import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../api";
import { AuthPage, Button, Dither, FormError } from "../ui";

type Status = "checking" | "done" | { error: string };

/**
 * The page the emailed link opens (`/verify#token=…`). Works without a session, so the
 * link can be opened on a different device than the one that signed up.
 */
export function VerifyLink() {
  const [status, setStatus] = useState<Status>("checking");
  // A token works once, so never spend one twice (React runs effects twice in dev).
  const tried = useRef(new Set<string>());

  useEffect(() => {
    const run = () => {
      const token = new URLSearchParams(location.hash.slice(1)).get("token");
      if (!token) {
        if (tried.current.size === 0) setStatus({ error: "This link is incomplete. Open the link from the email again." });
        return;
      }
      if (tried.current.has(token)) return;
      tried.current.add(token);
      // Take the token out of the address bar and history right away.
      history.replaceState(null, "", "/verify");
      setStatus("checking");
      api.verifyEmail(token).then(
        () => setStatus("done"),
        (err) => setStatus({ error: errorMessage(err) }),
      );
    };
    run();
    // Opening a newer link in this same tab only changes the fragment.
    addEventListener("hashchange", run);
    return () => removeEventListener("hashchange", run);
  }, []);

  if (status === "checking") {
    return (
      <AuthPage title="Verifying your email…">
        <div className="flex items-center gap-3 text-[14px] text-muted">
          <Dither className="size-5" />
          <span>One moment.</span>
        </div>
      </AuthPage>
    );
  }
  if (status === "done") {
    return (
      <AuthPage title="Email verified" subtitle="You're all set. Your account is ready.">
        <Button type="button" onClick={() => location.assign("/")}>
          Continue
        </Button>
      </AuthPage>
    );
  }
  return (
    <AuthPage title="That link didn't work" subtitle="Log in and we'll send you a new one.">
      <div className="flex flex-col gap-4">
        <FormError>{status.error}</FormError>
        <Button type="button" onClick={() => location.assign("/")}>
          Go to log in
        </Button>
      </div>
    </AuthPage>
  );
}
