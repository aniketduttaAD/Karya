# syntax=docker/dockerfile:1
FROM docker.io/library/node:26-bookworm-slim AS base
RUN npm install -g pnpm@12
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build
RUN pnpm --filter @erp/server deploy --prod --legacy /out/server

FROM docker.io/library/node:26-bookworm-slim AS server
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/server .
USER node
CMD ["node", "dist/main.api.js"]

FROM docker.io/library/caddy:2 AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv/web
COPY --from=build /repo/apps/admin/dist /srv/admin
