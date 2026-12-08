# syntax=docker/dockerfile:1
# Which stage is the result when no --target is given (Railway sets this per service).
ARG TARGET=server
FROM docker.io/library/node:26-bookworm-slim AS base
RUN npm install -g pnpm@12
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm turbo run build
RUN pnpm --filter @erp/server deploy --prod --legacy /out/server
# an optional peer drags the TypeScript compiler into the runtime tree; nothing there runs it
RUN rm -rf /out/server/node_modules/.pnpm/typescript@* /out/server/node_modules/.pnpm/@typescript+*

FROM docker.io/library/node:26-bookworm-slim AS server
ENV NODE_ENV=production
# security fixes newer than the base image; npm is not needed at runtime and bundles its own libraries
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
COPY --from=build --chown=node:node /out/server .
USER node
CMD ["node", "dist/main.api.js"]

FROM docker.io/library/caddy:2 AS web
RUN apk upgrade --no-cache
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY deploy/Caddyfile.railway /etc/caddy/Caddyfile.railway
COPY --from=build /repo/apps/web/dist /srv/web
COPY --from=build /repo/apps/admin/dist /srv/admin

FROM ${TARGET} AS final
