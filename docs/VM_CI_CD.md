# VM-only CI/CD

All dependency installation, tests, audits, and image builds run on the VM. Neither option pushes images to GHCR. The production database and runtime secrets remain on the VM.

## Implemented: self-hosted runner

1. Install a dedicated GitHub Actions runner **on the deployment VM**, restrict its runner group to this repository, and apply the labels `linux` and `koonpinai-vm`. The checked-in workflow runs only on pushes to `main` or a manual dispatch from `main`. Protect `main` and the `production` environment; never run untrusted pull-request code on this runner. Access to its Docker socket is effectively root access.
2. Provision a clean checkout with `origin` pointing to the project, Git credentials able to fetch `main`, Node/npm, Docker Compose, Python 3, and `flock`. The checkout must have no tracked or untracked changes when deployment starts. The script fetches, checks out and fast-forwards `main`, and re-executes the freshly fetched script while retaining its deployment lock.
3. Set protected `production` environment variables `VM_DEPLOY_PATH` (absolute checkout path) and `VM_DEPLOY_ENV_FILE` (absolute path to a root/operator-controlled shell file outside the checkout). The latter is sourced as code: restrict write access. It must export the `KOONPINAI_*_DIR` paths in `operations/selfhost/compose-paths.EXAMPLE.conf`; image values are generated locally from the checked-out commit and need not be supplied. The runtime secret directory must contain the five required runtime files; the operator directory must contain `migration.json` using the dedicated migrator. The runner account must preserve UID 1001 ownership and permissions when replacing the manifest.
4. The script runs `npm ci --ignore-scripts --no-audit --no-fund`, typecheck, lint, unit tests, and `npm audit --audit-level=high`; any failure stops deployment. It then builds web and tools using the Compose build overlay, waits for PostgreSQL, verifies the entire migration ledger without performing migrations, and starts the web service with health checking. On failure after switching, it restores the previous manifest and image and waits for rollback health. First deployments have no prior image to restore. Database changes, backups, rollback compatibility, and external real-SSO verification remain separate operator tasks.

To invoke manually on the VM, load the same trusted configuration and run:

```bash
cd /absolute/path/to/checkout
set -a; source /absolute/path/to/deploy.env; set +a
./scripts/deploy-vm.sh
```

The script is intentionally main-only and does not run browser E2E or an image scanner. It never loads Compose `.env` files. Base images may be downloaded by Docker on the VM; built web and tools images remain local.

## Alternative: minimal SSH trigger

Instead of installing the self-hosted runner, an operator can replace the workflow with a lightweight SSH-only GitHub Actions job. The job must do no checkout, tests, auditing, image builds, or registry publishing on its GitHub-hosted runner; it should validate and use `VM_HOST`, `VM_USER`, `VM_SSH_KEY`, `VM_DEPLOY_PATH`, and an independently verified `VM_SSH_KNOWN_HOSTS`, connect with `StrictHostKeyChecking=yes`, and invoke the same script on the VM after sourcing a fixed, private configuration file on the VM. SSH keys should be limited to the deployment account, and `VM_DEPLOY_PATH` must be validated as an absolute shell-safe path before embedding it into a remote command. This is an alternative configuration, **not a second enabled workflow**; do not enable both triggers against the same deployment. Protect the environment and verify the SSH host key out of band. All npm, audit, Docker build, migration-check and health operations remain inside `deploy-vm.sh` on the VM.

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
   "${compose[@]}" --profile operations run --rm --no-deps tools migrate --config=/run/operator/migration.json --approve-target=koonpinai --approve-through=0002
   "${compose[@]}" --profile operations run --rm --no-deps tools access --config=/run/operator/admin.json --approve-target=koonpinai
   "${compose[@]}" --profile operations run --rm --no-deps tools check-migrations --config=/run/operator/migration.json
   ```

   For existing databases, use the appropriate approved migration or restore procedure instead. The deploy script only checks the migration ledger; it never initializes roles or applies migrations.
4. Run `./scripts/deploy-vm.sh` with the trusted path-only environment loaded. It runs checks, builds both images with the source revision as `KOONPINAI_BUILD_ID`, computes the SHA-256 of the new image's `/app/runtime-artifact.json`, updates the external manifest, verifies migrations and waits for healthy services. On a failed switch it attempts to restore the prior manifest and web image. Never place `.env*` files or credential variables in the web image/container.
5. Terminate HTTPS at a properly configured reverse proxy and forward canonical host and HTTPS protocol to `127.0.0.1:${KOONPINAI_WEB_PORT:-3000}`. Only the app port is published; readiness is on the container-private health port. After the script returns, refresh `KOONPINAI_BUILD_ID` and the two image variables as in step 3 (the script may have fetched a newer commit; its exports do not persist in your shell). Verify with `"${compose[@]}" exec -T web node runtime/healthcheck.mjs` and inspect `"${compose[@]}" ps`/logs without exposing secrets. Then verify the external HTTPS certificate, login redirect and approved OIDC callback; a healthy `/ready` does not verify live SSO.
