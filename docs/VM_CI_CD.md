# GitHub-hosted CI and VM-local promotion

## CI and release evidence

`Verify Koonpinai` runs on standard GitHub-hosted Linux runners for pull requests and pushes to main. The application job installs the locked graph, runs typecheck, lint, units with TLS enabled, Python promotion regressions, dependency audit, Playwright, standalone artifact build and production HTTP smoke. The containers job builds web and tools, performs native PostgreSQL and exact Compose rehearsals, and verifies a distinct synthetic rollback image preserves rows, ledger and sessions. Trivy scans web, tools and the pinned PostgreSQL image, blocking fixable HIGH/CRITICAL findings. The CI rollback fixture uses the same source with a separate build identity. Staging must also demonstrate rollback to the actual previous accepted release.

Only a main push run can upload an artifact with deployable images. The bundle contains the web/tools image config IDs, scanned PostgreSQL image ID, build commit and CI run/attempt, application artifact SHA-256 and image archive SHA-256. GitHub records the outer artifact digest. Keep the workflow's Actions, scanner and container base pins under review. Artifact retention is seven days. An expired artifact or a rerun with no artifact for its own attempt requires a new full verification run.

## Approval and privileges

1. Require reviewed main changes and the hosted application/containers checks. Protect workflow, Dockerfile and release script changes with the same controls. Give the production environment required reviewers, disable self-approval where available, prohibit bypass where supported, and permit only main deployments.
2. A deployment runner must be restricted by GitHub runner-group policy to the reviewed deployment workflow at a trusted ref. An arbitrary workflow on the public repository must have no route to that runner. A label, environment name and branch filter alone do not provide this restriction. If the account/plan cannot enforce it, leave the workflow disabled and use a separate private deployment control repository or an approved operator-run promotion from verified GitHub evidence.
3. Keep repo variable `KOONPINAI_ENABLE_VM_DEPLOY` unset until activation is explicitly approved. Configure repository variable `KOONPINAI_RUNNER_GROUP` with the approved restricted group. The workflow also requires GitHub to report main as protected. Set production environment variable `VM_DEPLOY_ENV_FILE=/etc/koonpinai/deploy.env` when provisioning is approved. Checkout comes from the approved dispatch SHA. The workflow no longer needs a persistent `VM_DEPLOY_PATH`.
4. Dispatch manually on main with the current full commit and its successful verification run ID. The hosted gate checks repository, workflow ID, push event, branch, exact commit, final conclusion, run attempt and unique unexpired artifact. The protected job independently rechecks GitHub and requires the same artifact ID. The operator CLI uses the same provenance check. The downloader verifies the raw GitHub ZIP digest before reading it, accepts only the two bounded regular-file entries, and checks the embedded image archive digest before Docker loads it. A stale or differently approved SHA fails closed. Dispatch from an older SHA is intentionally unsupported by this workflow.
5. A dedicated runner with UID/GID 1001 needs access to the local rootful Docker socket. Treat Docker access as root-equivalent. Keeping the runtime directories separate still constrains the web container and other host users. Use a trusted maintenance checkout for the backup systemd service. Production backup and deploy share one durable host lock.

## Manual operator promotion (without a VM runner)

1. Leave `KOONPINAI_ENABLE_VM_DEPLOY` unset. In GitHub Actions, select the successful `Verify Koonpinai` **push to main** run for the approved full commit SHA. Confirm both jobs succeeded and the deployable artifact from that run attempt is still available. A pull request run is not deployable.
2. On the Linux VM, use a trusted checkout at that exact commit and an authorized deployment operator. Prepare the root-controlled configuration, healthy PostgreSQL with the reviewed migrations, and replica mount described below. Run:

   ```bash
   ./scripts/deploy-vm.sh <commit> <verification_run_id> <config_path>
   ```

   Replace the placeholders with the full SHA, numeric GitHub Actions run ID, and absolute path to the deployment config (for example, `/etc/koonpinai/deploy.env`).

3. Require a successful exit before accepting the release. The CLI checks GitHub provenance and artifact digests, then switches only web and verifies that the expected image is healthy. If promotion fails, follow the recovery guidance below; do not rebuild on the VM or bypass verification.

## On-VM state and recovery

Use [the deployment config template](../operations/selfhost/deploy.EXAMPLE.conf). The parser accepts literal assignments with no shell evaluation. The config and its parents must be root-controlled, and the file must be runner-readable. Runtime, manifest staging and state directories have UID/GID 1001 and mode 0700. Runtime files are exactly five and mode 0400. Manifest staging is a separate directory on the same filesystem. The deployment requires a separately mounted NFS/NFSv4/CIFS filesystem, with the exact source, mountpoint and type from the approved config. Use a distinct off-VM system and secure export transport.

Before promotion, separately provision a healthy PostgreSQL instance whose image ID matches the CI evidence and apply the reviewed migration set under a separate approval. Promotion verifies the ledger read-only and never brings up or changes PostgreSQL. It validates the archive, loaded image identities, application artifact and runtime secret format, then switches web only by local image ID. Acceptance requires the exact image to be running and healthy. No dependency install or container build runs on the VM.

The state directory stores Compose files per commit, the current and previous accepted release identities, and an atomic write-ahead journal. A failed or interrupted switch restores the prior runtime manifest and verified web image; on first failure it stops the unsuccessful web container. Recovery never rolls back database writes. A surviving pending journal is recovered before a new switch and that invocation exits for operator review. If recovery fails, keep the journal and both images and diagnose the DB readiness, state and Docker service before retrying. Do not edit journal files to bypass an error. Any change to the deployment config or unjournaled active stack needs a separate, approved reconciliation. Keep the previous accepted web and tools images until a new fallback has been exercised. Never prune database volumes or backups during a release.

The scheduled backup service runs as the dedicated operator, uses the accepted tools image, and shares the replica mount check and lock. The tools container also requires a network filesystem on its bound replica path to prevent an unmounted local directory from accepting the copy. Install the service and timer only after an off-VM receipt and isolated restore are demonstrated. Test mount disappearance, process interruption, daemon restart and recovery on private staging before enabling the workflow in production.

The former VM build overlay has been removed. The standalone proposed Compose file is a historical isolated-runtime reference. Keep raw Docker access limited to authorized operators, since Docker administrators can start containers independently of the managed release procedure.
