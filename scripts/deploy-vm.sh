#!/usr/bin/env bash
# Deploy only prebuilt, explicitly selected images; never apply database DDL.
set -Eeuo pipefail
umask 077
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
cd "$root"
: "${KOONPINAI_WEB_IMAGE:?Set a reviewed immutable web image}"
: "${KOONPINAI_TOOLS_IMAGE:?Set a reviewed immutable tools image}"
: "${KOONPINAI_WEB_SECRET_DIR:?Set the runtime secret directory}"
: "${KOONPINAI_OPERATOR_SECRET_DIR:?Set the operator secret directory}"
for var in KOONPINAI_POSTGRES_TLS_DIR KOONPINAI_POSTGRES_ADMIN_DIR KOONPINAI_BACKUP_DIR KOONPINAI_BACKUP_REPLICA_DIR; do
  [[ -n ${!var:-} && -d ${!var} ]] || { echo "Missing directory: $var" >&2; exit 1; }
done
for cmd in docker python3 flock; do command -v "$cmd" >/dev/null || { echo "Missing $cmd" >&2; exit 1; }; done
[[ -f "$KOONPINAI_OPERATOR_SECRET_DIR/migration.json" && ! -L "$KOONPINAI_OPERATOR_SECRET_DIR/migration.json" ]] || { echo 'Missing migration.json' >&2; exit 1; }
manifest="$KOONPINAI_WEB_SECRET_DIR/koonpinai-runtime-manifest.json"
[[ -f $manifest && ! -L $manifest ]] || { echo 'Missing runtime manifest' >&2; exit 1; }
for file in database auth oidc ca.crt; do [[ -f "$KOONPINAI_WEB_SECRET_DIR/$file" ]] || { echo "Missing runtime file: $file" >&2; exit 1; }; done
exec 9>"${KOONPINAI_DEPLOY_LOCK:-/tmp/koonpinai-deploy.lock}"
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }
compose=(docker compose --env-file /dev/null -f operations/selfhost/compose.yaml)
"${compose[@]}" config --quiet
# Always pull immutable inputs before any service change.
docker pull "$KOONPINAI_WEB_IMAGE"
docker pull "$KOONPINAI_TOOLS_IMAGE"
artifact=$(docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --entrypoint node "$KOONPINAI_WEB_IMAGE" -e "process.stdout.write(require('crypto').createHash('sha256').update(require('fs').readFileSync('/app/runtime-artifact.json')).digest('hex'))")
[[ $artifact =~ ^[0-9a-f]{64}$ ]] || { echo 'Invalid artifact hash' >&2; exit 1; }
previous_id=$("${compose[@]}" ps -q web)
previous_image=''
if [[ -n $previous_id ]]; then previous_image=$(docker inspect --format '{{.Image}}' "$previous_id"); fi
backup=$(mktemp "${TMPDIR:-/tmp}/koonpinai-manifest.XXXXXXXX")
cp -p -- "$manifest" "$backup"
changed=false
rollback() {
  local status=$?
  trap - ERR INT TERM
  if [[ $changed == true ]]; then
    echo 'Deployment failed; restoring the previous manifest and image.' >&2
    "${compose[@]}" logs --no-color --tail=100 web >&2 || true
    cp -p -- "$backup" "$manifest"
    if [[ -n $previous_image ]]; then
      KOONPINAI_WEB_IMAGE="$previous_image" "${compose[@]}" up -d --no-deps --wait --wait-timeout "${KOONPINAI_HEALTH_TIMEOUT:-180}" web || echo 'ROLLBACK_FAILED: manual intervention required' >&2
    else
      "${compose[@]}" stop web || true
    fi
  fi
  rm -f -- "$backup"
  exit "$status"
}
trap rollback ERR INT TERM
"${compose[@]}" up -d --wait --wait-timeout "${KOONPINAI_HEALTH_TIMEOUT:-180}" postgres
"${compose[@]}" --profile operations run --rm --no-deps tools check-migrations --config=/run/operator/migration.json
# Treat the manifest as changed before replacement so interruptions roll it back.
changed=true
# Atomic replacement preserves the file mode/owner as the deploy user.
python3 - "$manifest" "$artifact" <<'PY'
import json, os, sys, tempfile
path, digest = sys.argv[1:]
with open(path, encoding='utf-8') as f: manifest = json.load(f)
manifest['artifactSha256'] = digest
fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix='.manifest-')
try:
    old = os.stat(path)
    os.fchmod(fd, old.st_mode & 0o777)
    if (old.st_uid, old.st_gid) != (os.geteuid(), os.getegid()):
        os.fchown(fd, old.st_uid, old.st_gid)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2); f.write('\n'); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)
finally:
    if os.path.exists(tmp): os.unlink(tmp)
PY
"${compose[@]}" up -d --remove-orphans --wait --wait-timeout "${KOONPINAI_HEALTH_TIMEOUT:-180}" web
rm -f -- "$backup"
trap - ERR INT TERM
echo 'Deployment completed; web and database are healthy.'
