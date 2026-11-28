# Multi-Gravity Zero-Knowledge E2EE Relay
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/relay/package.json apps/relay/tsconfig.json ./apps/relay/

RUN npm ci --workspace=@multigravity/shared --workspace=@multigravity/relay --include-workspace-root=false --ignore-scripts

COPY packages/shared/src ./packages/shared/src
COPY apps/relay/src ./apps/relay/src

RUN npm run build --workspace=@multigravity/shared && npm run build --workspace=@multigravity/relay

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/relay/package.json ./apps/relay/package.json
COPY --from=builder /app/apps/relay/dist ./apps/relay/dist

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/healthz >/dev/null || exit 1

CMD ["node", "apps/relay/dist/index.js"]
