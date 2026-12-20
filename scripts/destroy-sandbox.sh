#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${1:-${PROJECT_ROOT}/.env.sandbox}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

: "${SANDBOX_ROOT:=/tmp/gitlab-sync-sandbox}"

case "${SANDBOX_ROOT}" in
  ""|"/"|"/tmp"|"/var"|"/home"|"/root"|"${PROJECT_ROOT}")
    echo "ERROR: refusing to remove unsafe SANDBOX_ROOT: ${SANDBOX_ROOT}" >&2
    exit 1
    ;;
esac

rm -rf "${SANDBOX_ROOT}"
echo "Sandbox removed: ${SANDBOX_ROOT}"