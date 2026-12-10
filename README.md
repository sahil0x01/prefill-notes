# prefill

Zero-knowledge everyday apps: the server stores and syncs your data but can't read it. Notes comes first.

## What's here

| Path | What |
| --- | --- |
| `apps/landing-web` | Notes landing page + waitlist form (React, Vite, Tailwind v4) |
| `apps/notes-api` | Waitlist API (Rust, Axum, sqlx, Postgres) |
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
| `GET /api/me` | Account, plan, usage and the wrapped key bundle; `401` without a session |

Sessions are random 256-bit tokens in an `HttpOnly`, `SameSite=Strict` cookie, stored
as SHA-256 hashes, valid for 30 days. Rate limits are per IP and per email, in memory.

Needs `AUTH_SECRET` (32+ random characters) in the environment. `COOKIE_SECURE`
defaults to `true`; `.env.example` turns it off for plain-http local dev.

**Plans.** Free is 100 MB of storage with every feature. Paid plans differ by storage
only. They are rows in the `plans` table (`storage_limit_bytes`); only `free` exists
until billing lands. `storage_used_bytes` is kept per user for enforcing the limit.

Not built yet: email verification, password change, and recovering an account with the
recovery key.

## Waitlist API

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

Production runs at <https://notes.prefill.here> on the prefill VPS, next to the
code and track stacks. Notes brings no Caddy or Postgres of its own:

- `deploy/compose.prod.yml` runs `notes-web` (the built landing page, served by
  a small Caddy) and `notes-api` (the waitlist API) on the code stack's network,
  `prefill-code-prod_default`.
- The shared Caddy (`/opt/prefill-code/Caddyfile`) terminates HTTPS and routes
  `/api/*` to `notes-api` and everything else to `notes-web`; the site block is
  in `deploy/shared-caddy.Caddyfile`.
- The waitlist is stored in schema `prefill_notes` of the shared Postgres.

On the server, `/opt/prefill-notes/.env` (mode 600) holds
`DATABASE_URL=postgres://prefill_notes:<password>@postgres:5432/prefill`.

```bash
cd /opt/prefill-notes && git pull --ff-only
docker compose -f deploy/compose.prod.yml up -d --build
curl -fsS https://notes.prefill.here/api/health
```

The code stack's nightly backup dumps the whole shared database, so it covers
the waitlist.

## License

MIT. See [LICENSE](LICENSE).
