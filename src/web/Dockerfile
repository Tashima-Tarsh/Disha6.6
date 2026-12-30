# syntax=docker/dockerfile:1
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --prefer-offline --no-audit
COPY . .
# Local compose builds can omit the optional role/skill bundle; release CI
# populates web/.agents before docker build. Always create the source directory.
# Build-time placeholders satisfy web/lib/server/env.ts validation during
# `next build` page-data collection; runtime values are injected by the
# orchestrator (ECS/compose) and are never baked into the image.
ARG DISHA_AUTH_MODE=password
ARG DISHA_JWT_SECRET=build-only-jwt-secret-at-least-32-chars
ARG DISHA_AUTH_PEPPER=build-only-pepper-at-least-32-chars
ARG DISHA_DEV_PASSWORD=build-only-dev-password-12-plus
ARG DISHA_WORKER_TOKEN=build-only-worker-token-at-least-24
ARG DISHA_ALLOW_STATELESS_AUTH=true
ARG DISHA_BRAIN_URL=http://localhost:8080
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ENV DISHA_AUTH_MODE=$DISHA_AUTH_MODE \
    DISHA_JWT_SECRET=$DISHA_JWT_SECRET \
    DISHA_AUTH_PEPPER=$DISHA_AUTH_PEPPER \
    DISHA_DEV_PASSWORD=$DISHA_DEV_PASSWORD \
    DISHA_WORKER_TOKEN=$DISHA_WORKER_TOKEN \
    DISHA_ALLOW_STATELESS_AUTH=$DISHA_ALLOW_STATELESS_AUTH \
    DISHA_BRAIN_URL=$DISHA_BRAIN_URL \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
RUN mkdir -p .agents && npm run build

FROM node:22-alpine AS runner
ARG NEXT_BUILD_DIR=.next
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng

RUN addgroup --system --gid 1001 nextjs \
  && adduser --system --uid 1001 nextjs

COPY --chown=nextjs:nextjs public ./public
COPY --from=builder --chown=nextjs:nextjs /app/${NEXT_BUILD_DIR}/standalone ./
COPY --from=builder --chown=nextjs:nextjs /app/${NEXT_BUILD_DIR}/static ./${NEXT_BUILD_DIR}/static
COPY --chown=nextjs:nextjs database ./database
COPY --chown=nextjs:nextjs data ./data
COPY --from=builder --chown=nextjs:nextjs /app/.agents ./.agents
COPY --chown=nextjs:nextjs scripts ./scripts

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
