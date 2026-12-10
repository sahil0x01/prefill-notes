import { useCallback, useEffect, useState } from "react";
import { api, type Me } from "./api";
import { vault } from "./crypto/client";
import { Login } from "./screens/Login";
import { Shell } from "./screens/Shell";
import { Signup } from "./screens/Signup";
import { Unlock } from "./screens/Unlock";
import { VerifyEmail } from "./screens/VerifyEmail";
import { VerifyLink } from "./screens/VerifyLink";

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "anon" }
  /** Signed in, but the keys aren't in memory (a reload). */
  | { kind: "locked"; me: Me }
  | { kind: "ready"; me: Me };

type Page = "login" | "signup";

const pageFromPath = (): Page => (location.pathname === "/signup" ? "signup" : "login");

export function App() {
  // The emailed link works without a session, so it is handled before any account state.
  return location.pathname === "/verify" ? <VerifyLink /> : <Main />;
}

function Main() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [page, setPage] = useState<Page>(pageFromPath);

  useEffect(() => {
    const onPop = () => setPage(pageFromPath());
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  const load = useCallback(() => {
    setState({ kind: "loading" });
    api.me().then(
      async (me) => {
        if (!me) return setState({ kind: "anon" });
        setState((await vault.isUnlocked()) ? { kind: "ready", me } : { kind: "locked", me });
      },
      () => setState({ kind: "error" }),
    );
  }, []);

  useEffect(load, [load]);

  const go = (to: Page) => {
    history.pushState(null, "", `/${to}`);
    setPage(to);
  };

  const logout = async () => {
    await vault.lock();
    await api.logout().catch(() => {});
    history.replaceState(null, "", "/login");
    setPage("login");
    setState({ kind: "anon" });
  };

  switch (state.kind) {
    case "loading":
      return <main className="grid min-h-dvh place-items-center text-[14px] text-muted">Loading…</main>;
    case "error":
      return (
        <main className="grid min-h-dvh place-items-center px-4 text-center text-[14.5px]">
          <div>
            <p>Couldn't reach the server.</p>
            <button onClick={load} className="mt-3 font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
              Try again
            </button>
          </div>
        </main>
      );
    case "anon": {
      const done = (me: Me) => {
        history.replaceState(null, "", "/");
        setState({ kind: "ready", me });
      };
      return page === "signup" ? <Signup onDone={done} goLogin={() => go("login")} /> : <Login onDone={done} goSignup={() => go("signup")} />;
    }
    case "locked":
      return <Unlock me={state.me} onDone={() => setState({ kind: "ready", me: state.me })} onLogout={logout} />;
    case "ready": {
      const { me } = state;
      return me.user.email_verified ? (
        <Shell me={me} onLogout={logout} />
      ) : (
        <VerifyEmail me={me} onVerified={(latest) => setState({ kind: "ready", me: latest })} onLogout={logout} />
      );
    }
  }
}
