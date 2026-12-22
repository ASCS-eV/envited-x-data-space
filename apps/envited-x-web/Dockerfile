# syntax=docker/dockerfile:1
# ENVITED-X web: SPA served by Caddy, /api/* proxied to the API (single origin).
# Build from the repo root:  docker build -f apps/envited-x-web/Dockerfile -t envited-x-web .
# Run:                       docker run -p 8080:80 -e API_UPSTREAM=api:8788 envited-x-web

FROM node:22-slim AS build
WORKDIR /repo
ENV HUSKY=0 NX_DAEMON=false NX_NO_CLOUD=true NX_SKIP_NX_CACHE=true

# Manifests first (npm workspaces need every workspace package.json): the
# `npm ci` layer stays cached until dependencies change.
COPY package.json package-lock.json .npmrc ./
COPY --parents apps/*/package.json libs/*/package.json ./
RUN npm ci --legacy-peer-deps --no-audit --no-fund

# Build-time public config (baked into the bundle).
ARG VITE_SIMPULSEID_URL=http://localhost:15202
ENV VITE_SIMPULSEID_URL=${VITE_SIMPULSEID_URL}

COPY . .
RUN npx nx build envited-x-web --configuration=production && rm -f apps/envited-x-web/dist/package.json

FROM caddy:2-alpine
COPY apps/envited-x-web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/envited-x-web/dist /srv
EXPOSE 80
