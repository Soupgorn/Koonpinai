# Manual VM deployment

Run the checks and deployment manually from the VM. No GitHub Actions workflow or self-hosted runner is required. Images remain local to the VM.

## Manual deployment checklist (no runner)

Use the detailed provisioning and recovery instructions in [SELF_HOSTED_POSTGRES.md](SELF_HOSTED_POSTGRES.md); never run bootstrap or migrations against an existing database without a reviewed backup and change plan.

1. Install Node.js **24.x** and npm, Docker Engine with Compose, Git, Python 3 and `flock` on the Linux VM. Reserve build memory in addition to the web and PostgreSQL container limits. Check out a clean, reviewed `main` with an `origin` that can be fetched. `deploy-vm.sh` updates that checkout to `origin/main`; it is not a deployment of uncommitted work.
2. Provision external directories using `operations/selfhost/compose-paths.EXAMPLE.conf`. The PostgreSQL TLS server certificate needs SANs `postgres` and `localhost`; use a trusted CA, with the server key accessible only to UID 999. Keep admin, migrator and runtime credentials distinct. Configure the web directory for UID 1001 (0700 directory, 0400 files) with exactly `koonpinai-runtime-manifest.json`, `database`, `auth`, `oidc`, and `ca.crt`; start with `operations/selfhost/runtime-manifest.EXAMPLE.json`. Set `authUrl` to the canonical HTTPS origin with trailing slash, and pin the self-hosted endpoint and dedicated runtime URL using `sslmode=verify-full`. Keep credentials out of shell arguments, the repository and Compose environment. The operator directory must contain `migration.json` and the independently protected migrator credential and CA. See the provisioning guide for complete role/configuration requirements.
3. Load the trusted, path-only shell environment file outside the checkout (`set -a; source /absolute/path/to/deploy.env; set +a`). For a **new, explicitly approved empty database only**, build the images and initialize the database. The following uses the reviewed checkout; the admin configuration must be provisioned as described in the provisioning guide. Do not run bootstrap against an existing database.

   ```bash
   export KOONPINAI_BUILD_ID="$(git rev-parse HEAD)"
   export KOONPINAI_WEB_IMAGE="koonpinai-web:$KOONPINAI_BUILD_ID"
   export KOONPINAI_TOOLS_IMAGE="koonpinai-tools:$KOONPINAI_BUILD_ID"
   compose=(docker compose --env-file /dev/null -f operations/selfhost/compose.yaml -f operations/selfhost/compose.build.yaml)
   "${compose[@]}" --profile operations build web tools
   "${compose[@]}" up -d --wait postgres
   "${compose[@]}" --profile operations run --rm --no-deps tools bootstrap --config=/run/operator/admin.json --approve-target=koonpinai
   "${compose[@]}" --profile operations run --rm --no-deps tools migrate --config=/run/operator/migration.json --approve-target=koonpinai --approve-through=0003
   "${compose[@]}" --profile operations run --rm --no-deps tools access --config=/run/operator/admin.json --approve-target=koonpinai
   "${compose[@]}" --profile operations run --rm --no-deps tools check-migrations --config=/run/operator/migration.json
   ```

   For existing databases, use the appropriate approved migration or restore procedure instead. The deploy script only checks the migration ledger; it never initializes roles or applies migrations.
4. Run `./scripts/deploy-vm.sh` with the trusted path-only environment loaded. It runs checks, builds both images with the source revision as `KOONPINAI_BUILD_ID`, computes the SHA-256 of the new image's `/app/runtime-artifact.json`, updates the external manifest, verifies migrations and waits for healthy services. On a failed switch it attempts to restore the prior manifest and web image. Never place `.env*` files or credential variables in the web image/container.
5. Terminate HTTPS at a properly configured reverse proxy and forward canonical host and HTTPS protocol to `127.0.0.1:${KOONPINAI_WEB_PORT:-3000}`. Only the app port is published; readiness is on the container-private health port. After the script returns, refresh `KOONPINAI_BUILD_ID` and the two image variables as in step 3 (the script may have fetched a newer commit; its exports do not persist in your shell). Verify with `"${compose[@]}" exec -T web node runtime/healthcheck.mjs` and inspect `"${compose[@]}" ps`/logs without exposing secrets. Then verify the external HTTPS certificate, login redirect and approved OIDC callback; a healthy `/ready` does not verify live SSO.

## Upgrading an existing database to the central semester (migration 0003)

Needs separate approval. In order:

1. Back up.
2. `git pull --ff-only origin main`, then build the images from that checkout.
3. `tools migrate --approve-through=0003`, then `tools access`.
4. Run `./scripts/deploy-vm.sh`.
5. Point `KOONPINAI_TOOLS_IMAGE` in `/etc/koonpinai/compose-paths.conf` at the new tools image and run one backup. An older image rejects the new tables, so the nightly backup would fail.
6. An admin opens `/admin` and sets the first semester (this deletes no classes).
