import { useEffect, useRef, type ReactNode } from "react";
import { EncryptDemo } from "./components/EncryptDemo";
import { WaitlistForm } from "./components/WaitlistForm";
import { PlanProvider } from "./plan";

export function App() {
  useReveal();
  return (
    <PlanProvider>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-ink focus:px-3 focus:py-2 focus:text-paper"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Screens />
        <YouVsServer />
        <Hosting />
        <Faq />
        <Join />
      </main>
      <Footer />
    </PlanProvider>
  );
}

/* ── helpers ─────────────────────────────────────────────────────── */

function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1180px] px-5 sm:px-8 ${className}`}>{children}</div>;
}

function H2({ children }: { children: ReactNode }) {
  return <h2 className="text-[28px] leading-tight font-semibold tracking-[-0.025em] sm:text-[32px]">{children}</h2>;
}

/** Notched window with a hard shadow, used for the video and screenshots. */
function Frame({ children, bar = true }: { children: ReactNode; bar?: boolean }) {
  return (
    <div className="hard-shadow">
      <div className="notch bg-ink p-[1px]">
        <div className="notch overflow-hidden bg-paper">
          {bar && (
            <div aria-hidden className="flex h-7 items-center gap-1.5 border-b border-hair bg-side px-3">
              <span className="size-[7px] bg-ink/25" />
              <span className="size-[7px] bg-ink/25" />
              <span className="size-[7px] bg-ink/25" />
            </div>
          )}
          {children}
        </div>
      </div>
    </div>
  );
}

function scrollToJoin() {
  const el = document.getElementById("join");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  window.setTimeout(
    () => el?.querySelector<HTMLInputElement>("input[type=email]")?.focus({ preventScroll: true }),
    350,
  );
}

/* ── header ──────────────────────────────────────────────────────── */

const REPO_URL = "https://github.com/sahil0x01/prefill-notes";

function GitHubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function Logo() {
  return (
    <a href="#" className="flex items-center gap-2" aria-label="prefill home">
      <img src="/favicon.svg" alt="" width={20} height={20} className="[image-rendering:pixelated]" />
      <span className="text-[16px] font-semibold tracking-tight">prefill</span>
    </a>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-hair bg-paper/90 backdrop-blur-sm">
      <Container className="flex h-14 items-center justify-between gap-6">
        <Logo />
        <div className="flex items-center gap-6">
          <nav aria-label="Sections" className="hidden items-center gap-6 sm:flex">
            <a href="#hosting" className="text-[13px] text-muted transition-colors duration-100 hover:text-ink">
              Self-hosting
            </a>
            <a href="#faq" className="text-[13px] text-muted transition-colors duration-100 hover:text-ink">
              FAQ
            </a>
          </nav>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            aria-label="Source code on GitHub"
            title="Source code on GitHub"
            className="notch-sm grid size-8 place-items-center text-ink transition-colors duration-100 hover:bg-side"
          >
            <GitHubIcon />
          </a>
          <span className="px-btn" style={{ filter: "drop-shadow(2px 2px 0 var(--color-ink))" }}>
            <button onClick={scrollToJoin} className="notch-sm bg-ink px-3.5 py-1.5 text-[13px] font-medium text-paper">
              Join the waitlist
            </button>
          </span>
        </div>
      </Container>
    </header>
  );
}

/* ── hero ────────────────────────────────────────────────────────── */

function DemoVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      v.pause();
      v.controls = true;
    } else {
      v.play().catch(() => (v.controls = true));
    }
  }, []);
  return (
    <video
      ref={ref}
      className="block aspect-[1440/900] w-full bg-paper"
      poster="/demo/notes-demo-poster.jpg"
      muted
      loop
      playsInline
      preload="metadata"
      aria-label="prefill Notes demo: opening a notebook, writing a page with an embedded canvas, saving it, searching, drawing on a canvas, and the same notebook as the server sees it"
    >
      <source src="/demo/notes-demo.webm" type="video/webm" />
      <source src="/demo/notes-demo.mp4" type="video/mp4" />
    </video>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-hair">
      <div aria-hidden className="dot-grid absolute inset-0 [mask-image:linear-gradient(to_bottom,black,transparent_60%)]" />
      <Container className="relative pt-16 pb-20 sm:pt-24 sm:pb-28">
        <div className="mx-auto flex max-w-[640px] flex-col items-center text-center">
          <h1 className="text-[44px] leading-[1.04] font-semibold tracking-[-0.035em] text-balance sm:text-[64px]">
            Notes the server can't read.
          </h1>
          <p className="mt-5 max-w-[480px] text-[18px] leading-[1.6] text-pretty text-muted">
            Encrypted in your browser before they're saved. Open source, and free to self-host.
          </p>
          <div className="mt-8 flex w-full justify-center text-left">
            <WaitlistForm />
          </div>
        </div>
        <div className="mx-auto mt-14 max-w-[1080px] sm:mt-20">
          <Frame>
            <DemoVideo />
          </Frame>
        </div>
      </Container>
    </section>
  );
}

/* ── screens ─────────────────────────────────────────────────────── */

function Shot({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  return (
    <figure className="reveal">
      <Frame bar={false}>
        <img src={src} alt={alt} loading="lazy" width={1440} height={900} className="block h-auto w-full" />
      </Frame>
      <figcaption className="mt-4 text-[15px] font-medium">{caption}</figcaption>
    </figure>
  );
}

function Screens() {
  return (
    <section className="border-b border-hair bg-side py-20 sm:py-28">
      <Container>
        <div className="reveal mb-12">
          <H2>Text, drawings and search.</H2>
        </div>
        <div className="grid gap-x-8 gap-y-12 md:grid-cols-3">
          <Shot
            src="/demo/text-page.jpg"
            alt="A text page titled Postgres index notes with a canvas diagram embedded under the paragraph"
            caption="Canvases embedded inside text pages"
          />
          <Shot
            src="/demo/canvas-page.jpg"
            alt="A canvas page with boxes, arrows and a sticky note on a dot grid"
            caption="Canvas pages for diagrams and sketches"
          />
          <Shot
            src="/demo/search.jpg"
            alt="The ⌘K search palette showing results for sync"
            caption="⌘K search that runs on your device"
          />
        </div>
      </Container>
    </section>
  );
}

/* ── you vs server ───────────────────────────────────────────────── */

function YouVsServer() {
  const steps = [
    "Your password makes the key, in your browser.",
    "Pages are encrypted before they're uploaded.",
    "The server only ever gets the encrypted copy.",
  ];
  return (
    <section className="border-b border-hair py-20 sm:py-28">
      <Container className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="reveal">
          <H2>What the server sees</H2>
          <ol className="mt-8 space-y-5">
            {steps.map((s, i) => (
              <li key={s} className="flex items-baseline gap-4 text-[17px] leading-[1.5]">
                <span className="font-mono text-[13px] text-muted">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
        <div className="reveal">
          <EncryptDemo />
        </div>
      </Container>
    </section>
  );
}

/* ── hosting ─────────────────────────────────────────────────────── */

function Hosting() {
  return (
    <section id="hosting" className="border-b border-hair py-20 sm:py-28">
      <Container className="grid gap-6 md:grid-cols-2">
        <div className="reveal notch bg-ink p-[1px]">
          <div className="notch flex h-full flex-col bg-ink p-7 text-paper sm:p-9">
            <p className="text-[22px] font-semibold tracking-tight">Host it yourself</p>
            <p className="mt-1 text-[15px] text-paper/60">
              Free and MIT licensed.{" "}
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="underline decoration-paper/30 underline-offset-4 hover:decoration-paper">
                Code on GitHub
              </a>
            </p>
            <pre className="mt-8 border-t border-paper/15 pt-6 font-mono text-[14px]">
              <span className="text-paper/45">$ </span>docker compose up -d
              <span aria-hidden className="block-cursor ml-2" />
            </pre>
          </div>
        </div>
        <div className="reveal notch bg-ink p-[1px]">
          <div className="notch flex h-full flex-col bg-paper p-7 sm:p-9">
            <p className="text-[22px] font-semibold tracking-tight">Or let us host it</p>
            <p className="mt-1 text-[15px] text-muted">
              Free for 100 MB, with every feature. Need more room? Paid plans add storage, monthly or yearly. Prices go to the waitlist first.
            </p>
            <div className="mt-8 border-t border-hair pt-6">
              <button onClick={scrollToJoin} className="text-[14px] font-medium underline decoration-hair decoration-2 underline-offset-4 hover:decoration-ink">
                Join the waitlist
              </button>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}

/* ── faq ─────────────────────────────────────────────────────────── */

const FAQ: [string, string][] = [
  ["Can you read my notes?", "No. The key is made from your password in your browser and never sent to us."],
  ["What if I forget my password?", "Use the recovery key you get at signup. Lose both and the notes can't be decrypted."],
  ["What does it cost?", "Hosted Notes is free for up to 100 MB of storage, with every feature included. Paid plans add more storage. Self-hosting is free with no limit."],
  ["Can I share a notebook?", "Not in the first version."],
  ["When does it open?", "No date yet. The waitlist hears first."],
];

function Faq() {
  return (
    <section id="faq" className="border-b border-hair py-20 sm:py-28">
      <Container className="grid gap-8 md:grid-cols-[1fr_1.6fr]">
        <div className="reveal">
          <H2>Questions</H2>
        </div>
        <div className="reveal border-t border-ink">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group border-b border-hair">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <span aria-hidden className="font-mono text-[16px] text-muted group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="pb-5 text-[15px] leading-[1.65] text-muted">{a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

/* ── join + footer ───────────────────────────────────────────────── */

function Join() {
  return (
    <section id="join" className="bg-ink py-20 text-paper sm:py-28">
      <Container className="flex flex-col items-center text-center">
        <H2>Join the waitlist</H2>
        <p className="mt-3 text-[16px] text-paper/60">One email when Notes opens.</p>
        <div className="mt-8 flex w-full justify-center text-left">
          <WaitlistForm tone="dark" />
        </div>
      </Container>
    </section>
  );
}

function Footer() {
  return (
    <footer className="py-10">
      <Container className="flex flex-col gap-3 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
        <Logo />
        <div className="flex items-center gap-5">
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="flex items-center gap-2 transition-colors duration-100 hover:text-ink">
            <GitHubIcon size={15} />
            Source on GitHub
          </a>
          <p>No analytics or cookies on this page.</p>
        </div>
      </Container>
    </footer>
  );
}
