# prefill

Zero-knowledge everyday apps: the server stores and syncs your data but can't read it. Notes comes first.

## What's here

| Path | What |
| --- | --- |
| `apps/landing-web` | Notes landing page with get-started and sign-in links (React, Vite, Tailwind v4) |
| `apps/notes-api` | Accounts, sync and billing API (Rust, Axum, sqlx, Postgres) |
| `apps/demo-video` | Hero demo video (Remotion), built from the Notes design. `pnpm --filter @prefill/demo-video render` writes the MP4, WebM and poster into `apps/landing-web/public/demo`; `stills` writes the screenshots |
| `deploy/compose.yml` | A local Postgres for development |
| `deploy/compose.prod.yml` | Production: landing page + API on the shared VPS network |

## Database: one Postgres, one schema per product

prefill doesn't run a Postgres per product. Every product uses the same Postgres
server, and keeps its tables in its own schema, reached through its own login:

| Product | Schema | Login |
| --- | --- | --- |
| Notes (accounts and waitlist) | `prefill_notes` | `prefill_notes` |

The API sets `search_path` to its schema (`DATABASE_SCHEMA`, default `prefill_notes`) on
every connection, so its tables and sqlx's `_sqlx_migrations` history live there and
never in `public` or another product's schema. Migrations run on startup. If the
schema is missing and the login is allowed to create it, the API creates it.

One-time setup on the shared Postgres, as a superuser:

```sql
CREATE ROLE prefill_notes LOGIN PASSWORD '<strong password>';
CREATE SCHEMA prefill_notes AUTHORIZATION prefill_notes;
```

The login owns its schema and nothing else, so it can't read or change other products' tables.

## Tests

```bash
cargo test -p notes-api                    # API units
pnpm --filter @prefill/notes-web test      # real libsodium: login, password change, recovery
```

## Run locally

The dev Postgres stands in for the shared one, with the same login and schema:

```bash
cp .env.example .env
docker compose -f deploy/compose.yml up -d postgres   # Postgres on localhost:5434
docker exec -i prefill-postgres-1 psql -U prefill -d prefill <<'SQL'
CREATE ROLE prefill_notes LOGIN PASSWORD 'prefill_notes_dev';
CREATE SCHEMA prefill_notes AUTHORIZATION prefill_notes;
SQL
```

Then set `DATABASE_URL=postgres://prefill_notes:prefill_notes_dev@localhost:5434/prefill` in `.env` and:

```bash
cargo run -p notes-api              # API on :8080, runs migrations in prefill_notes
pnpm install && pnpm dev:landing       # landing page on :5180, proxies /api
pnpm dev:notes                         # the app on :5181, proxies /api
```

## Accounts and plans

Zero-knowledge: the browser turns the password into keys with Argon2id and splits
the result in two. Only the **auth key** is sent (the server hashes it again); the
**wrap key** never leaves the browser. A random **account key** encrypts everything
the user owns and is stored wrapped twice, by the wrap key and by a **recovery key**
shown once at signup. A keypair is made at signup too (private half wrapped by the
account key) so sharing can come later without a key migration. All of this runs in
a Web Worker (`apps/notes-web/src/crypto`); unlocked keys are never on the main thread
and are not saved, so a reload asks for the password again.

| Endpoint | |
| --- | --- |
| `POST /api/auth/prelogin` `{email}` | KDF salt and cost. Unknown emails get a stable fake salt, so it can't be used to probe accounts |
| `POST /api/auth/signup` `{email, auth_key, kdf, keys}` | `201` + session cookie. `409 email_taken`, `400 invalid_*` |
| `POST /api/auth/login` `{email, auth_key}` | `200` + session cookie, or a generic `401 invalid_credentials` |
| `POST /api/auth/logout` | Deletes the session, clears the cookie |
| `POST /api/auth/verify-email` `{token}` | Confirms the address from the emailed link. No session needed; `400 invalid_token` if expired or used |
| `POST /api/auth/resend-verification` | Emails a fresh link (older ones stop working). Session required, 3 per 10 min |
| `POST /api/auth/recover/start` `{email, recovery_auth_key}` | Forgot the password: returns the account key wrapped by the recovery key, if the proof matches |
| `POST /api/auth/recover/finish` | Sets the new password keys *and a new recovery key*, signs out every session, returns `200` + a new session |
| `POST /api/account/password` | Change password (needs the current one). Other sessions are signed out |
| `POST /api/account/recovery-key` | Replace the recovery key (needs the current password) |
| `GET /api/records?since=N` | Encrypted records changed after change-feed position N (paged) |
| `PUT /api/records/{id}` `{base_version, ciphertext}` | Create (`base_version` 0) or update a record; `409 version_conflict`, `402 storage_full`, `403 email_unverified` |
| `DELETE /api/records/{id}?base_version=N` | Delete a record and free its storage |
| `GET /api/me` | Account, plan, usage and the wrapped key bundle; `401` without a session |

Sessions are random 256-bit tokens in an `HttpOnly`, `SameSite=Strict` cookie, stored
as SHA-256 hashes, valid for 30 days. Rate limits are per IP and per email, in memory.

Needs `AUTH_SECRET` (32+ random characters) in the environment. `COOKIE_SECURE`
defaults to `true`; `.env.example` turns it off for plain-http local dev.

**Notebooks and pages.** Everything a person writes is a *record*: an id, a version and a
blob. A notebook, a page, its title and which notebook it sits in are all *inside* the
ciphertext, sealed with the account key and bound to the record id, so the server sees
neither content nor structure. Writes name the version they started from; if another device
saved first the server answers `409`, the browser keeps the other device's version and saves
the local text as a "(conflicted copy)" page, so a typed word is never lost. Storage counts
the ciphertext bytes, checked under a row lock so two writes can't both squeeze under the
limit; shrinking and deleting are always allowed, even when full. Deleted records keep a row
(so other devices hear about it) but drop their bytes.

**The editor.** A TipTap rich text editor. The stored format is still plain markdown, so
pages stay portable and old pages open unchanged: headings, bold, italic, strike, code and
code blocks, links, bullet / numbered / task lists, quotes and rules. There is no toolbar: type `/` for a command menu (filters as you type, arrows and Enter to pick), use the
usual shortcuts, or markdown typed inline. Only `http`, `https` and `mailto` links are live,
and pasted or typed HTML is cut down to what the editor's schema allows. A change that
arrives from another device replaces the open page. Search runs in the browser over the
decrypted notes, so the server never sees a query. Export downloads a page, or everything, as markdown, built in the
browser.

**Folders, tabs and splits.** The sidebar is a tree of folders nested to any depth, with pages
inside them or at the top level. Right-click anywhere (a folder, a page, empty space) for
new page / new folder / rename / duplicate / export / delete; names are typed in place, F2
renames and Del deletes. Drag pages and folders onto a folder (or empty space for the top
level) to move them; dropping a folder into itself is refused. Opened pages become tabs.
Panes split right or down to any depth (up to six), like a code editor: the layout is a tree,
so a column can sit inside a row. Drag the divider between panes, or the edge of the sidebar,
to resize (arrow keys nudge, double-click resets); both are remembered, along with the open
tabs, in `localStorage` (page ids only, cleared on log out). Tabs work like a browser's: pin
(pinned tabs sit first and survive "close others"), reorder by dragging, drag onto another
pane's tab bar to move, or onto a pane's edge to split there; middle-click closes; the tab
menu has close others / to the right / all, reopen closed tab, split, show in sidebar, copy
path and export. Shortcuts: Ctrl/⌘ \\ split right (⇧ for down), Alt W close, Alt ⇧ T reopen,
Alt P pin, Alt N new page, Alt B sidebar, Alt [ and ] previous/next tab, Alt 1-9 jump to a tab.

**Drawings.** A page can be a drawing board (new drawing: sidebar, `Alt D`), on an infinite,
zoomable dot grid. Rectangles, ellipses and diamonds with text, lines and arrows (glued to shapes,
re-routed at right angles or straight, dashed, labelled), pen, text, sticky notes and images.
Stroke colour, fill, width and style from the properties panel; select, marquee, resize, copy and
paste, duplicate, group, lock, align and distribute, layer order, eraser, snap-to-grid, undo and
redo, export to PNG or SVG. Keys: V H R D O A L P T S I E, Del, ⌘Z, ⌘C/⌘X/⌘V, ⌘D, ⌘G, ⇧⌘L, ⇧1 fit,
G grid, Q keep tool.

A drawing is JSON in the page body (`notes/draw.ts` is the pure model, `screens/Canvas.tsx` the
board), so it is encrypted, versioned and synced like a text page. Images are separate encrypted
records the drawing points to, so a drawing stays small however many pictures it holds. There is no
size cap beyond the plan's storage; pictures nothing refers to are cleaned up after a day. Type
`/` in a text page to embed a drawing (saved as a `::drawing[id]` line); the embed is a live,
theme-coloured preview that opens the drawing on click.

**Files and PDFs.** Drop or paste any file into a text page (a `::file[id]` block: pictures, video
and audio play in place; other files get a download card) or onto a drawing (a file card; double-click
opens it). Each file is one more encrypted record, up to 25 MB, kept in Postgres like everything
else; files nothing refers to are cleaned up after a day. A PDF opens in the built-in reader
(`screens/PdfReader.tsx`, pdf.js, loaded on demand): drop one on the sidebar, a folder, an empty
pane, or use the import menu. Select text to highlight it in five colours, draw with the pen, pin
notes, erase, zoom, jump to a page, and list marks in the side panel. Marks are page fractions
stored in the reader page's encrypted body, so they sync and export (as markdown) like any page.

Media shows in place: pictures, video and sound play, and PDFs show a page at a time with a Read
button. Each file can be an embed or just a link, the way `![x](y)` differs from `[x](y)`: the
Link/Embed button on a file in a text page (saved as `::file[id]` or `::file[id link]`), and "Show as
a link" or "Show in place" in a canvas card's right-click menu. Files the browser can't show are
always links.

**Links and backlinks.** Type `[[` in a text page to link to another page (or make one); links show
the page's current title (saved as `[[id|Title]]`, exported as `[[Title]]`). Each text page lists
the pages that link to it or embed it under "Linked from". This is worked out in the browser from the
decrypted pages; the server sees none of it.

**Pixel icons.** Controls are icons, not words: 16x16 bitmaps with 1px strokes, drawn in
`src/icons-art.ts` with a few line and box primitives so diagonals step like pixel art, and
rendered crisp in the current text colour. Every one keeps a `title` and `aria-label`. Add
one with `draw((c) => { c.rect(…); c.line(…); })`; a test checks they are all 16x16.

**Status bar.** Like nvim, the bottom line carries everything that is state rather than
content: save state (SAVED / SAVING / OFFLINE / ERROR), folder › page, word count, page
export and delete, storage, theme, account and log out. The top of the page stays empty.

**Themes.** Auto (follows the system), Paper, Sepia, Dark, Nord and Terminal. A theme only
swaps five colour variables in `styles.css` (`html[data-theme=…]`), so add one by adding a
block there and an entry in `src/theme.ts`. The choice is kept in `localStorage`.

**Loading.** Every wait uses one animation, a dither that pulses and drifts in the current
text colour: `<Loading/>` for whole screens, `<Dither/>` for small marks, and `busy` on
`<Button>`. Reach for those rather than writing a new spinner.

**Recovery and password changes.** Nothing a person owns is encrypted with the password
directly, so neither needs a re-encryption: the account key is just wrapped again.

- *Change password* (Security page): the browser opens the account key with the current
  password, wraps it under keys from the new one, and sends those. The current password
  is checked twice (locally by opening the key, and by the server against the login hash).
- *Recover* (`/recover`): the recovery key never leaves the browser. The browser derives a
  separate subkey from it, the **recovery auth key**, and sends that as proof; the server
  keeps an Argon2id hash of it. If it matches, the server returns the account key wrapped by
  the recovery key. The browser opens it, wraps it under the new password, **and under a new
  recovery key**, so the one just used is retired. Every session is signed out and a new one
  starts. A wrong email, wrong key, and an account with no recovery key all return the same
  `401 invalid_recovery`, after the same amount of hashing.
- *New recovery key* (Security page): for a lost key, or for accounts made before recovery
  keys could be used (the app nudges them).
- The owner is emailed after each of these ("your password was changed", and so on).

If a person loses both the password and the recovery key, their notes can't be opened by
anyone. That is the point of zero-knowledge, and the signup screen says so.

**Email verification.** A new account starts unverified. It can sign in and unlock, but the
app shows "Check your email" until the link is opened, and anything that stores data must
refuse unverified accounts (`user.email_verified` in `GET /api/me`). Links hold a random
256-bit token in the URL *fragment* (so it never reaches a server log or a `Referer`),
are stored as SHA-256 hashes, work once, and expire after 24 hours; a new link replaces
older ones. The link works from any device, and the waiting page notices on its own.
Accounts still unverified after 7 days are deleted (hourly job), so a typo doesn't hold an
address forever.

| Setting | |
| --- | --- |
| `APP_URL` | Public address of the app, used in links. Required when verification is on |
| `RESEND_API_KEY`, `MAIL_FROM` | Send through Resend's API, e.g. `re_…` and `prefill Notes <hi@prefill.here>`; the sending domain must be verified in Resend |
| `SMTP_URL`, `MAIL_FROM` | Any SMTP server instead, e.g. `smtps://resend:<api key>@smtp.resend.com:465`. Used only when `RESEND_API_KEY` is not set |
| `LOG_EMAILS=true` | Local dev: write the message, link included, to the API log instead of sending it |
| `REQUIRE_EMAIL_VERIFICATION=false` | Self-hosting without a mail server: accounts are verified at once |

The API refuses to start with verification on and no way to send mail, so a misconfigured
deploy fails loudly instead of locking everyone out.

**Large files in object storage (Cloudflare R2).** Set `R2_ACCOUNT_ID` (or `R2_ENDPOINT` for any
S3-compatible server), `R2_BUCKET`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` and files over
1 MB (up to 100 MB) are encrypted in the browser, in 4 MiB pieces, and uploaded straight to the
bucket with a short-lived signed URL; Postgres keeps only a small record with the name and type.
The server hands out URLs and keeps a ledger (`blobs`) so the bytes count against the plan from
the moment room is reserved; it deletes the object when the file is deleted, when an upload is
never finished (hourly check), and when the account is deleted. The bucket needs a CORS rule
allowing GET, PUT and HEAD from the app's origin. With no `R2_*` settings, files stay inside
records (25 MB cap), so nothing breaks.

**Plans.** Every plan has every feature; plans differ only in storage. They are rows in
the `plans` table, and `storage_used_bytes` is kept per user to enforce the limit.

| Plan | Storage | Monthly | Yearly |
| --- | --- | --- | --- |
| Free | 100 MB | $0 | $0 |
| Plus | 10 GB | $3 | $30 |
| Pro | 100 GB | $8 | $80 |
| Self-hosted | your disk | free | free |

Yearly is ten months' price. The landing page's `TIERS` (`apps/landing-web/src/App.tsx`)
repeats these numbers, so change both together.

Why this is sustainable: object storage (Cloudflare R2) is about $0.015 per GB-month with no
egress fee, so a completely full Pro account costs ~$1.50 a month to hold and a full Plus
account ~$0.15, against $6.67 and $2.50 of revenue. A free account at its limit costs
~$0.0015. The payment processor takes roughly 4% + $0.40 per charge, which hurts the monthly
price most and is why yearly is discounted. For comparison (late 2026): Bear $29.99/yr,
Obsidian Sync $4/mo billed yearly, Notesnook Pro $69.99/yr for 10 GB, Standard Notes
~$90-120/yr. Plus undercuts the 10 GB end and Pro is far cheaper per GB than any of them.

Over the limit, an account can still read, export and delete everything; it just can't add
more until it upgrades or frees space.

**Billing (Polar).** Polar's hosted checkout and customer portal take the payment and handle
card, plan changes and cancelling, so no card detail touches this app. The API starts a checkout
(`POST /api/billing/checkout {plan, interval}`), opens the portal (`POST /api/billing/portal`),
reports plans and the current subscription (`GET /api/billing`), and listens to Polar at
`POST /api/billing/webhook`, which moves the user between rows of `plans`. A user's id is sent as
Polar's external customer id and as checkout metadata, which is how a webhook finds the account.
The webhook verifies the Standard Webhooks signature (either secret form Polar uses; deliveries
more than five minutes off are refused), applies only the newest event, keeps the paid plan while
a payment is `past_due` or a cancellation is waiting for the period to end, and returns to `free`
when the subscription is revoked or unpaid. Billing is off until the token is set:

| Setting | |
| --- | --- |
| `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET` | Both or neither. An organization access token with checkouts and customer sessions scopes; the webhook endpoint (`/api/billing/webhook`) should send the `subscription.*` events |
| `POLAR_PRODUCT_PLUS_MONTHLY`, `…_PLUS_YEARLY`, `…_PRO_MONTHLY`, `…_PRO_YEARLY` | Polar product ids, one per plan and interval; required once Polar is on. Prices must match the `plans` table |
| `POLAR_SERVER` | `production` (default) or `sandbox`, Polar's isolated test environment with its own tokens |

Run against Polar's sandbox: checkout with a test card, a declined card, the portal, cancelling,
changing plan, and deleting an account while subscribed (it revokes the subscription first and
refuses to delete if Polar won't). Not testable there: a renewal that fails months later. The
token needs `checkouts:write`, `customer_sessions:write` and `subscriptions:write`.

**Leaving a plan.** Changing plan and cancelling happen in the app (`POST /api/billing/change`,
`/cancel`, `/resume`), and the server refuses a smaller plan, or cancelling to free, while the
user stores more than that plan holds (`409 over_plan_limit`). The page says how much to free, and
the user exports and deletes themselves; the server never deletes anyone's notes. The checks
can't cover Polar's own portal (its cancel button), or a payment that fails and ends the
subscription. In both cases the user simply lands over the limit, and the account stays
readable: reading, exporting and deleting always work, only adding more is refused.

**Account page.** Plan and storage with upgrade, change plan and manage billing; change
password; make a new recovery key; delete account (asks for the password and the word
`delete`, ends any subscription, then removes the account and its records through the foreign
keys). The footer storage meter opens it, and an out-of-storage save error links to it.

**Import and export.** `Import markdown files…` in the command palette makes a page per
`.md`, `.markdown` or `.txt` file (up to 5 MB each), using a leading `# heading` as the title.
It is read in the browser and saved encrypted like any page. Export is per page, or everything.

**Legal.** `/terms` and `/privacy` are public pages describing what the product does today
(`apps/notes-web/src/screens/Legal.tsx`). They are a starting point, not legal advice: have
them reviewed and say who runs the service before taking payments. `VITE_SUPPORT_EMAIL` adds
a contact line.

**Backups.** `deploy/backup.sh` writes a compressed dump of the Notes schema and keeps the
newest 14; `deploy/restore-check.sh` restores one into a throwaway database and counts what
came back, without touching the live data. Run the first daily from cron, copy the folder off
the machine, and run the second now and then.

Not built yet: changing the email address, two-factor sign-in, and a list of signed-in
devices to sign out one by one.

## Waitlist API (no longer used by the landing page)

`POST /api/waitlist` with `{ "email": "...", "plan": "hosted" | "self-host" | "undecided", "product": "notes" }`

- Always `200 {"ok":true}` for a valid email, new or repeat, so the list can't be probed.
  A repeat signup only changes the stored plan when a plan is given.
- `400` `invalid_email` / `invalid_plan` / `invalid_product`; `429` `rate_limited` (5 per IP per 10 min, in memory).
- Honeypot field `website`: filled in → silently accepted and dropped.
- Stores email, product, plan and timestamp only. No IPs, user agents or tracking ids.

`GET /api/health` checks the database.

Export the list:

```bash
psql "$DATABASE_URL" -c "\copy (select email, plan, created_at from prefill_notes.waitlist order by created_at) to stdout csv header"
```

## Deploy

Production runs on the prefill VPS, next to the code and track stacks, on one host,
<https://notes.prefill.here>: the landing page at `/` for visitors, the Notes app (`/login`,
`/signup`, and `/` once signed in) and its API under `/api`. Add an A/AAAA record for that host
before the first deploy. Notes brings no Caddy or Postgres of its own:

- `deploy/compose.prod.yml` runs `notes-web` (the landing page), `notes-app` (the
  Notes app) and `notes-api` on the code stack's network, `prefill-code-prod_default`.
  The two web containers are static files behind a small Caddy each; the app's has a
  stricter CSP (`deploy/app.Caddyfile`) that allows WebAssembly for libsodium.
- The shared Caddy (`/opt/prefill-code/Caddyfile`) terminates HTTPS and routes
  `/api/*` to `notes-api`, `/bugs/*` to Bugsink's ingest, the landing page's own files
  (`/landing-assets/*`, `/demo/*`) and `/` for people without a session cookie to `notes-web`,
  and everything else to `notes-app`. The site block is in `deploy/shared-caddy.Caddyfile`.
- Accounts and the waitlist are stored in schema `prefill_notes` of the shared Postgres.

On the server, `/opt/prefill-notes/.env` (mode 600) holds
`DATABASE_URL=postgres://prefill_notes:<password>@postgres:5432/prefill` and
`AUTH_SECRET` (`openssl rand -base64 32`), `APP_URL=https://notes.prefill.here`,
`RESEND_API_KEY` and `MAIL_FROM` (the sending domain verified in Resend). The API refuses to
start without a way to send mail. Add the `POLAR_*` settings above to turn on paid plans.

```bash
cd /opt/prefill-notes && git pull --ff-only
docker compose --env-file .env -f deploy/compose.prod.yml up -d --build
curl -fsS https://notes.prefill.here/api/health
```

**Error tracking.** Point it at Bugsink (or Sentry) and uncaught errors, panics, failed
requests and anything the API logs at `error` arrive as reports. Set `SENTRY_DSN` for the API,
and `VITE_SENTRY_DSN` plus `TRACKER_ORIGIN` for the app (the DSN is baked into the app image, so
rebuild it; leave `TRACKER_ORIGIN` empty when the DSN is on the app's own host, as in production, where
the shared Caddy forwards `/bugs/*` to Bugsink, so the DSN is `https://<key>@notes.prefill.here/bugs/<id>`;
otherwise it is the tracker's address, added to the page's CSP). Unset, nothing
is sent and nothing extra is loaded. Reports never contain note text, titles, file names, keys,
request bodies, cookies, query strings, IP addresses or emails: only the error, its stack, the
route (ids replaced by `:id`), the app version and an anonymous account id. Every API response
carries `X-Request-Id`; the same id is on that request's log lines (`LOG_FORMAT=json`) and on both
the server's and the browser's report, so one failure can be followed across all three. A crash
screen shows a short report code a user can send you. Source maps are not uploaded, so browser
stack traces are minified.

The shared Caddy needs the updated site blocks too: copy
`deploy/shared-caddy.Caddyfile` into `/opt/prefill-code/Caddyfile` and reload it.

The code stack's nightly backup dumps the whole shared database, so it covers
the waitlist.

## License

MIT. See [LICENSE](LICENSE).
