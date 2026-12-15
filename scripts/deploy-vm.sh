#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 3 ]] || { echo 'Usage: deploy-vm.sh APPROVED_COMMIT VERIFICATION_RUN_ID DEPLOY_CONFIG' >&2; exit 2; }
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
exec python3 -I -B "$root/scripts/deploy-release.py" "$root" "$@"
