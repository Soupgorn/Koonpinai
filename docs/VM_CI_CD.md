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
