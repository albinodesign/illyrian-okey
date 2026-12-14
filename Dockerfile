# ILLYRIAN OKEY — single-node production image
# Node 24 LTS is recommended (built-in SQLite is stable there; Node 22 also works).
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-bookworm-slim AS builder
WORKDIR /app
ARG NEXT_PUBLIC_APP_URL=https://okey.example.com
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOST=0.0.0.0
ENV PORT=3000
ENV DATA_DIR=/data
RUN groupadd --system --gid 1001 okey && useradd --system --uid 1001 --gid okey okey \
    && mkdir -p /data && chown -R okey:okey /data
COPY --from=builder --chown=okey:okey /app/package.json /app/package-lock.json ./
COPY --from=builder --chown=okey:okey /app/node_modules ./node_modules
COPY --from=builder --chown=okey:okey /app/.next ./.next
COPY --from=builder --chown=okey:okey /app/public ./public
COPY --from=builder --chown=okey:okey /app/dist-server ./dist-server
COPY --from=builder --chown=okey:okey /app/next.config.ts ./next.config.ts
USER okey
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist-server/main.mjs"]
