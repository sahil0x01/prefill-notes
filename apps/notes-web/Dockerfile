# Build context: the repository root.
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# --frozen-lockfile checks every workspace project, so all manifests are needed.
COPY apps/landing-web/package.json apps/landing-web/
COPY apps/notes-web/package.json apps/notes-web/
COPY apps/demo-video/package.json apps/demo-video/
RUN pnpm install --frozen-lockfile --filter @prefill/notes-web
COPY apps/notes-web apps/notes-web
RUN pnpm --filter @prefill/notes-web build

FROM caddy:2-alpine
COPY deploy/app.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/apps/notes-web/dist /srv
