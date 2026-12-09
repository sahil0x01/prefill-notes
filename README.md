# prefill

Zero-knowledge everyday apps: the server stores and syncs your data but can't read it. Notes comes first.

## What's here

| Path | What |
| --- | --- |
| `apps/landing-web` | Notes landing page + waitlist form (React, Vite, Tailwind v4) |
| `apps/waitlist-api` | Waitlist API (Rust, Axum, sqlx, Postgres) |
| `apps/demo-video` | Hero demo video (Remotion), built from the Notes design. `pnpm --filter @prefill/demo-video render` writes the MP4, WebM and poster into `apps/landing-web/public/demo`; `stills` writes the screenshots |
| `deploy/compose.yml` | Postgres for dev; full stack (Caddy + API + Postgres) with `--profile app` |

## Run locally

```bash
cp .env.example .env
docker compose -f deploy/compose.yml up -d postgres   # Postgres on localhost:5434
cargo run -p waitlist-api                              # API on :8080, runs migrations
pnpm install && pnpm dev:landing                       # site on :5180, proxies /api
```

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
docker exec prefill-postgres-1 psql -U prefill -c "\copy (select email, plan, created_at from waitlist order by created_at) to stdout csv header"
```

## Deploy

```bash
pnpm build:landing
SITE_ADDRESS=your.domain POSTGRES_PASSWORD=... docker compose -f deploy/compose.yml --profile app up -d --build
```

Caddy serves `apps/landing-web/dist`, proxies `/api` to the API, and gets HTTPS automatically.

## License

MIT. See [LICENSE](LICENSE).
