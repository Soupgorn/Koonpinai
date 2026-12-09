# Koonpinai production readiness plan

The project owner authorizes each stage and owns application, database, CI, CD and infrastructure. KMITL client registration still needs the authorized KMITL administrator. Every command here is proposed and **NOT EXECUTED**.

## Phase 3. VM prerequisites and access

1. Obtain CloudStack console access and review ACLs, routing/NAT, existing snapshots and the attached disk's CloudStack volume ID, project owner and recovery obligations. Read-only evidence: `lsblk -o NAME,SIZE,FSTYPE,MOUNTPOINTS`, `findmnt`, `ss -lntu`, `sudo sshd -T`. Leave `/dev/vdb` untouched, including formatting, partitioning and mounting. Choose separately approved persistent storage with a documented rebuild policy and a measured DB/backup growth budget.
2. Use Ubuntu-supported packages for Git, CA roots, curl, Python 3, `util-linux` and proxy. Follow Docker's signed Ubuntu Resolute repository instructions and select explicit approved versions for `docker-ce`, `docker-ce-cli`, `containerd.io`, `docker-buildx-plugin` and `docker-compose-plugin`. After approval, record `apt-cache policy <packages>`, install the selected versions via `sudo apt-get install <packages-and-versions>`, then record `docker version`, `docker buildx version` and `docker compose version`. Verify local daemon access and Compose support for profiles, `run --pull never` and `up --wait`. Pin those versions in the operations handoff.
3. CI uses Node 24.24.0 and its bundled npm 11.21.3. Use the signed Node 24 security distribution for approved engineering checks. The production VM promotion path only needs the steps' Git, Python and Docker/Compose toolchain. Host Ubuntu Node 22.22.1 meets the package engine floor but is below upstream 22.24.0. Resolve vendor backport coverage or replace the host engineering toolchain after approval.
4. Reserve UID/GID 1001 for a dedicated promotion identity after checking `getent passwd 1001` and `getent group 1001`. Give Docker access only to trusted operations accounts. Use key-only SSH, restrict port 22 to approved management networks at CloudStack and host layers, and test an independent SSH session from those networks before disconnecting. Allow HTTPS ingress only at the approved stage and keep app/DB ports private. Check Docker's firewall interaction and effective IPv4/IPv6 exposure. Keep repository runner access disabled until the workflow restriction in [VM CI/CD](VM_CI_CD.md) can be demonstrated or use a private control plane/operator promotion. For the chosen approved runner, use the verified runner distribution and register at the approved runner-group scope with labels `linux,x64,koonpinai-vm`, an identity without general sudo, and a protected service working directory.
5. Keep 4 GiB as a low-traffic **runtime staging** budget. Hosted CI builds the images, while local DC work is transfer/load, DB read-only checking and restart. Test memory, disk I/O, upload/download and restore with `free -h`, `docker stats --no-stream`, `df -h`, service health and OOM/restart logs. Avoid concurrent backup/promotion; the example backup uses the same lock. Use 8 GiB or more if builds must run beside services. Add 2–4 GiB swap only with evidence of transient memory pressure, approved storage and acceptable latency. Set bounded container log rotation, persistent systemd logs and alerts for disk usage, memory, service health, certificate expiry and backup age.

**Approval gate:** Approve host package, storage, users, SSH/firewall, runner access and monitoring changes individually. Verify console/key access, no 5432 ingress, patched tooling and measured staging headroom before proceeding.

## Phase 4. PostgreSQL target and data strategy

Use the scanned PostgreSQL 17.12 image ID and checked-out Compose configuration, the private internal network and reviewed durable storage. Confirm UID 999 writes the DB volume; leaf certificate SANs cover `postgres` and the local healthcheck name `localhost`. Require TLS 1.3 and SCRAM. Clients use the approved CA and verify-full. The DB administrator is `postgres`, the DDL owner is `koonpinai_migrator`, and the web credential is `koonpinai_runtime` with runtime pool size 2 and restricted grants.

Below `tools …` means `docker compose --project-name <isolated-project> --env-file <paths> -f operations/selfhost/compose.yaml --profile operations run --rm --no-deps tools …`. First use `docker compose … config --quiet` and `docker compose … up -d --wait postgres` after target approval.

- **A. Fresh synthetic DB:** `tools bootstrap --config=/run/operator/admin.json --approve-target=koonpinai`; `tools migrate --config=/run/operator/migration.json --approve-target=koonpinai --approve-through=0002`; `tools access --config=/run/operator/admin.json --approve-target=koonpinai`. Seed synthetic records only. `tools check-migrations --config=/run/operator/migration.json` must confirm all three migration hashes. Verify account and timetable RLS, forced timetable RLS, FK/indexes, ownership, exact grants, no runtime DDL or ledger access, and negative TLS/hostname tests.
- **B. Approved archive:** Pin and verify the archive and separately delivered key. Confirm an empty isolated target; bootstrap roles, `tools verify --config=/run/operator/admin.json --backup=/backups/<archive>`, then `tools restore --config=/run/operator/admin.json --approve-target=koonpinai --approve-empty-target --backup=/backups/<archive>` and reconstruct grants using `access`. Compare complete row/schema/ledger fingerprints. If it has only the matching 0000–0001, review and authorize 0002 separately. Quarantine any divergent or retired API-first ledger.
- **C. Supabase migration:** Obtain explicit evidence of system of record, data owner and retained records. With source approval, use the runbook's source-readonly config, Direct/Session endpoint with verified CA and portable backup limited to approved application schemas. Verify encrypted archive and off-VM receipt, rehearse B, compare fingerprints and confirm provider/platform schemas are excluded. During cutover freeze writes, take a final verified source snapshot and repeat reconciliation before changing traffic. Never reset the existing source or overwrite an occupied target.

**Approval gate:** Approve exact target, roles/secrets, storage and data strategy before writing any DB. Approve source access, restore, migration and cutover separately.

## Phase 5. Configuration and secrets

Use the existing [.env.example](../.env.example) for development. A populated dev configuration has the following shape, with approved development-only values:

```dotenv
AUTH_URL=http://localhost:3000
AUTH_KEYCLOAK_ISSUER=https://sso.kmitl.ac.th/realms/kmitl
AUTH_KEYCLOAK_ID=<development-client-id>
AUTH_KEYCLOAK_SECRET=<development-client-secret>
AUTH_SECRET=<development-auth-secret>
DATABASE_URL=postgresql://koonpinai_runtime:<encoded-dev-password>@<dev-db-host>:5432/koonpinai?sslmode=verify-full
DATABASE_CA_FILE=/<dev-secret-dir>/ca.crt
ENABLE_UI_PREVIEW=false
DATABASE_POOL_MAX=2
```

Keep populated migration variables in a separate operator shell if using the standalone CLI. Managed Compose uses operator JSON and dedicated URL files.

| Runtime or operator file | Placeholder or template | Access |
|---|---|---|
| `/etc/koonpinai/deploy.env` | [Literal deployment assignments](../operations/selfhost/deploy.EXAMPLE.conf) | Root-owned 0640, runner-readable group and root-owned ancestor dirs |
| Runtime `koonpinai-runtime-manifest.json` | [Manifest template](../operations/selfhost/runtime-manifest.EXAMPLE.json); use reviewed SHA or 64 zeroes as an initial placeholder, replace at promotion | UID/GID 1001, directory 0700, five files 0400 |
| Runtime `database` | `postgresql://koonpinai_runtime:<encoded-runtime-password>@postgres:5432/koonpinai?sslmode=verify-full` | Same runtime directory |
| Runtime `auth`, `oidc`, `ca.crt` | `<stable-auth-secret-from-32-random-bytes>`, `<approved-KMITL-client-secret>`, `<approved-public-CA-PEM>` | Same runtime directory |
| Postgres TLS `server.crt`, `server.key`, `ca.crt` | `<leaf-certificate-PEM>`, `<private-key-PEM>`, `<public-CA-PEM>` | UID 999; private key 0400 |
| Postgres admin `password` | `<initial-db-admin-password>` | UID 999, directory 0700 and file 0400 |
| Operator `admin.json`, `migration.json`, `config.json` | [Operator template](../operations/selfhost/operator-config.EXAMPLE.json), approved endpoint pinned. Migration expected role `koonpinai_migrator`, `urlFile` `/run/operator/migration-url`, omit admin, key and bootstrap settings. Backup `config.json` uses admin URL and key, includes backup and replica roots, omits initial password refs | UID 1002, directory 0700 and files 0600 or 0400 |
| Operator `admin-url`, `migration-url`, `ca.crt` | Role-specific `postgresql://<authorized-role>:<encoded-password>@postgres:5432/koonpinai?sslmode=verify-full`, `<approved-public-CA-PEM>` | Operator directory only |
| Operator `portable.backup-key.json` | `{"format":1,"key":"<base64-encoded-32-random-bytes>"}`; independent escrow separate from archives | Operator directory, 0600 |
| Operator initial role files | `runtime-password` with `<runtime-password>`; `migration-password` with `<migrator-password>`; referenced only by bootstrap config | Operator directory, 0400 or 0600 |
| GitHub configuration | `VM_DEPLOY_ENV_FILE=/etc/koonpinai/deploy.env` on protected production; repository `KOONPINAI_RUNNER_GROUP=<restricted-group>` and `KOONPINAI_ENABLE_VM_DEPLOY=true` only after activation approval | GitHub controls and review; no database or application secrets in GitHub |

Root and runtime/operator paths must satisfy the exact ownership checks. Mount replica and staging directories before promotion and confirm they satisfy the independently pinned replica and same-filesystem staging requirements. Deliver secrets from an approved channel and verify presence/mode without reading into terminal output.

**Approval gate:** Approve secret provisioning and recipient access. Reuse or rotate existing credentials only after an authorized compatibility/security decision.

## Phase 6. Private staging and change rehearsal

1. Select a current reviewed main commit with a successful hosted run and retain the unique verified bundle. Clone a fresh, dedicated staging checkout at the exact SHA. Verify GitHub artifact digest, bundle checksum, image IDs, dependency/image results and synthetic test evidence.
2. Use an isolated VM or private environment with the intended UID/mount/network arrangements. For the promotion rehearsal, provision the DB in Compose project `koonpinai` on that isolated host and keep its bind-mounted database config at a stable path. For isolated DB bootstrap, obtain the tools image only from the successful CI artifact after verifying its GitHub ZIP digest, descriptor and inner archive hash. Pull the exact scanned PostgreSQL pin and compare image IDs. Leave web promotion to the verified GitHub download path. Provision PostgreSQL through the approved fresh/restore path first.
3. Configure the five runtime files and private HTTPS reverse proxy for the approved staging name, with canonical `Host`, `X-Forwarded-Host` and `X-Forwarded-Proto=https` set by the proxy. Validate config, permit private test clients only and direct upstream traffic to the loopback web binding.
4. On a staging host reserved for this Compose project, run `./scripts/deploy-vm.sh <approved-sha> <verification-run-id> <staging-config>` using the same validation and transaction logic as CD. Verify the running web ID, private readiness, HTTPS HTTP smoke, rollback evidence and the durable journal. First deployment requires no active unknown web service.
5. Perform a second deployment using a different verified release with compatible policy/schema. Test a first-deployment health failure, a failed subsequent switch, SIGTERM and a killed promotion with restart recovery. Verify restored manifest/previous image and unchanged session/data/ledger fingerprints. Execute forced failure only on disposable staging. Test readiness during DB outage and clean drain during retirement. No DB reinitialization, schema reversal or volume removal belongs in web rollback.

**Approval gate:** Approve the isolated environment and its data, DNS/HTTPS and staging deployment. A verified first deploy alone is insufficient for rollback acceptance.

## Phase 7. Application acceptance

| Area | Pass evidence |
|---|---|
| Mocked OIDC | Local synthetic Keycloak evidence for callback, state/nonce/PKCE checks, valid and denied identities, canonical redirects and secure cookie behavior |
| Live KMITL OIDC | Approved client and exact `https://<approved-staging-host>/api/auth/callback/keycloak`; authorized test user successfully signs in and logs out over HTTPS. Discovery-only success is tracked separately |
| Account/session | Profile/onboarding and current policy gate, pending/approved/suspended behavior, session revocation after logout/suspension and permission recheck without trusting client session updates |
| Timetables/admin | All entry CRUD, stale revision, ownership enforcement, shared views/availability for eligible accounts, private pending timetable, admin privilege checks and no cross-owner edits |
| DB/runtime | Forced timetable RLS, role/TLS validation failures, no public DB binding, persistence after container recreate, ready failure during outage, SIGTERM drains in-flight request and DB connections |
| Resources | Record p95 latency, memory/RSS, no OOM/restarts, I/O during encrypted backup and promotion, build artifact load time, and readiness/recovery duration. Agree thresholds with representative staging data before production |

Proposed suites: `npm run test:e2e`, `npm run test:auth:e2e`, `RUN_DATABASE_TLS_TESTS=true npm test`, `npm run test:staging:compose` on synthetic data. Live SSO requires explicit approval and KMITL coordination.

## Phase 8. Backup and disaster recovery

Use portable authenticated encrypted archives and a separately escrowed key. Replicate to an independent failure domain with NFSv4/CIFS access restricted to the operations network and verify a remote receipt. An encrypted archive on the VM alone is insufficient. Test loss of replica mount and check the scheduled service fails closed. Verify restored rows, schema, migration hashes, permissions and an app smoke using a fresh isolated DB and production-equivalent roles.

Proposed starting targets are **RPO ≤ 24 hours** and **RTO ≤ 4 hours**, subject to business approval and a timed end-to-end rebuild/restore exercise. Use the 03:00 Bangkok timer with failure and stale-receipt alerts. Schedule a verified backup before migrations/cutover. Use daily/weekly/monthly **7/4/3** retention candidates from the report-only tool; keep pre-migration archives pinned. Pruning requires approval and recovery evidence. Avoid exposing archives, raw keys or manifests in logs. On rebuild, recreate trusted infrastructure from this plan, restore into a verified empty target, reconstruct grants and promote the accepted release with exact identities. After production writes, preserve both states, freeze writers and reconcile or forward-fix rather than restoring over current data.

**Approval gate:** Approve storage, key custody, schedules, isolated restore, RPO/RTO and any eventual retention deletion separately.

## Phase 9. Production go/no-go

All evidence must be current for the exact commit and image IDs: passing security checks, trusted hosted CI and provenance, private staging acceptance and actual previous-image rollback, live KMITL SSO, correct roles/RLS/ledger, external HTTPS/network verification, independent backup/restore receipt with RPO/RTO, and signed-off data ownership/cutover strategy. Confirm alerting and an approved traffic reversal strategy before changing DNS or ingress. The project owner approves production activation and the production environment reviewer approves the exact release. No automatic schema migration, volume removal or backup deletion is part of that approval.
