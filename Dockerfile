# Stage 1: Build shared, server, and client
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY server/package.json server/tsconfig.json ./server/
COPY client/package.json client/tsconfig.json client/vite.config.ts client/index.html ./client/

RUN npm ci

COPY shared/src ./shared/src
COPY server/src ./server/src
COPY client/src ./client/src
COPY client/public ./client/public

RUN npm --workspace=shared run build \
  && npm --workspace=server run build \
  && npm --workspace=client run build

# Stage 2: Production runtime
FROM node:22-alpine AS runtime
WORKDIR /app

LABEL org.opencontainers.image.title="SimpleBookmarkManager (SBM)" \
      org.opencontainers.image.source="https://github.com/seehase/simple-bookmark-manager" \
      org.opencontainers.image.licenses="MIT"

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3333 \
    DATA_DIR=/data

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci --omit=dev --workspace=shared --workspace=server

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist
COPY docs ./docs

RUN mkdir -p /data && chown -R node:node /app /data

USER node
EXPOSE 3333
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3333/api/health || exit 1

CMD ["node", "server/dist/index.js"]
