# Build context is the repo root (see docker-compose.yml) — the whole
# monorepo is copied in because pnpm's lockfile covers every workspace
# package at once; installing against a partial copy risks a
# --frozen-lockfile mismatch.
FROM node:24-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /repo

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @visaiq/contracts build
RUN pnpm --filter @visaiq/mock-data build

# Build-time env (VITE_* vars are baked into the JS bundle, not read at
# runtime) — pass with --build-arg when building the image, e.g.:
#   docker build --build-arg VITE_API_BASE_URL=https://api.yourdomain.com \
#                --build-arg VITE_GOOGLE_WEB_CLIENT_ID=... -f apps/web/Dockerfile .
ARG VITE_API_BASE_URL
ARG VITE_GOOGLE_WEB_CLIENT_ID
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_GOOGLE_WEB_CLIENT_ID=$VITE_GOOGLE_WEB_CLIENT_ID
# 'business' builds the separate business product (its own routes only). Leave empty for the consumer app.
ARG VITE_PRODUCT
ENV VITE_PRODUCT=$VITE_PRODUCT

RUN pnpm --filter @visaiq/web build

# ---- Serve the static build with nginx ----
FROM nginx:alpine AS runtime
# A .template file (not conf.d/default.conf directly) so the official image's own
# docker-entrypoint.d/20-envsubst-on-templates.sh substitutes ${NGINX_PORT} at container start —
# each deployment's docker-compose file sets it to whatever port that deployment actually needs.
COPY apps/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
