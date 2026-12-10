# syntax=docker/dockerfile:1
# ENVITED-X API: self-contained ESM bundle (dist/main.mjs, no node_modules at runtime).
# Build from the repo root:  docker build -f apps/envited-x-api/Dockerfile -t envited-x-api .
# Run:                       docker run --env-file api.env -p 8788:8788 envited-x-api
# Migrate (one-shot):        docker run --rm --env-file api.env envited-x-api node dist/migrate.mjs

FROM node:22-slim AS build
WORKDIR /repo
ENV HUSKY=0 NX_DAEMON=false NX_NO_CLOUD=true NX_SKIP_NX_CACHE=true

# Manifests first: `npm ci` layer stays cached until dependencies change.
COPY package.json package-lock.json .npmrc ./
COPY --parents apps/*/package.json libs/*/package.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

COPY . .
RUN npx nx build envited-x-api

FROM node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8788 NODE_OPTIONS=--enable-source-maps
WORKDIR /app
# root-owned, read-only for the runtime user
COPY --from=build /repo/apps/envited-x-api/dist ./dist
USER node
EXPOSE 8788
CMD ["node", "dist/main.mjs"]
