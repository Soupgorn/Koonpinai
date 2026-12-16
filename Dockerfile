FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS builder
WORKDIR /app
COPY src ./src
COPY public ./public
COPY runtime ./runtime
COPY scripts/package-runtime.mjs scripts/copy-ocr-assets.mjs ./scripts/
COPY next.config.ts tsconfig.json postcss.config.mjs ./
ENV NEXT_TELEMETRY_DISABLED=1
ARG KOONPINAI_BUILD_ID
ARG KOONPINAI_BUILD_HEAP_MB=384
# The separate Webpack worker releases compiler memory before type checking.
# Keep all TypeScript checks; do not trade validation for a smaller build host.
RUN test -n "$KOONPINAI_BUILD_ID" && NODE_OPTIONS="--max-old-space-size=${KOONPINAI_BUILD_HEAP_MB}" KOONPINAI_BUILD_ID="$KOONPINAI_BUILD_ID" npm run build -- --webpack
RUN node scripts/package-runtime.mjs /artifact

FROM node:24-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --gid 1001 nodeapp && useradd --uid 1001 --gid nodeapp --no-create-home nodeapp
COPY --from=builder --chown=nodeapp:nodeapp /artifact ./
USER nodeapp
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=6s --start-period=45s --retries=3 CMD ["node", "runtime/healthcheck.mjs"]
CMD ["node", "runtime/launch.mjs", "/run/secrets/koonpinai-runtime-manifest.json"]
