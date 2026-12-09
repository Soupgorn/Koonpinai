# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
# Fetch the signed-checksum-verified upstream Linux amd64 release.
FROM scratch AS node-release
ADD --checksum=sha256:dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.gz /node.tar.gz

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS os-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libatomic1 libstdc++6 \
      libc-bin=2.41-12+deb13u6 libzstd1=1.5.7+dfsg-1+deb13u1 \
    && rm -rf /var/lib/apt/lists/*

FROM os-base AS patched-node
ARG TARGETARCH
ENV NODE_VERSION=24.24.0
RUN --mount=from=node-release,source=/node.tar.gz,target=/tmp/node.tar.gz,ro \
    test "$TARGETARCH" = amd64 \
    && tar -xzf /tmp/node.tar.gz -C /usr/local --strip-components=1 \
    && test "$(node --version)" = "v$NODE_VERSION" \
    && npm --version

FROM patched-node AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS builder
WORKDIR /app
COPY src ./src
COPY public ./public
COPY runtime ./runtime
COPY scripts/package-runtime.mjs ./scripts/package-runtime.mjs
COPY next.config.ts tsconfig.json postcss.config.mjs ./
ENV NEXT_TELEMETRY_DISABLED=1
ARG KOONPINAI_BUILD_ID
ARG KOONPINAI_BUILD_HEAP_MB=384
# The separate Webpack worker releases compiler memory before type checking.
# Keep all TypeScript checks; do not trade validation for a smaller build host.
RUN test -n "$KOONPINAI_BUILD_ID" && NODE_OPTIONS="--max-old-space-size=${KOONPINAI_BUILD_HEAP_MB}" KOONPINAI_BUILD_ID="$KOONPINAI_BUILD_ID" npm run build -- --webpack
RUN node scripts/package-runtime.mjs /artifact

FROM os-base AS runner
ENV NODE_VERSION=24.24.0
COPY --from=patched-node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd --gid 1001 nodeapp && useradd --uid 1001 --gid nodeapp --no-create-home nodeapp
COPY --from=builder --chown=nodeapp:nodeapp /artifact ./
USER nodeapp
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=15s --timeout=6s --start-period=45s --retries=3 CMD ["node", "runtime/healthcheck.mjs"]
CMD ["node", "runtime/launch.mjs", "/run/secrets/koonpinai-runtime-manifest.json"]
