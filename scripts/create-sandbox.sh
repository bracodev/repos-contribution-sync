#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${1:-${PROJECT_ROOT}/.env.sandbox}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: env file not found: ${ENV_FILE}" >&2
  exit 1
fi

set -a
source "${ENV_FILE}"
set +a

: "${SANDBOX_ROOT:?Missing SANDBOX_ROOT}"
: "${SANDBOX_BARE_REMOTE:?Missing SANDBOX_BARE_REMOTE}"
: "${MIRROR_REPO_PATH:?Missing MIRROR_REPO_PATH}"
: "${MIRROR_STATE_DIR:?Missing MIRROR_STATE_DIR}"
: "${GITHUB_TARGET_BRANCH:=main}"
: "${MIRROR_AUTHOR_NAME:=bracodev-sandbox}"
: "${MIRROR_AUTHOR_EMAIL:=brayan262@gmail.com}"

mkdir -p "${SANDBOX_ROOT}" "${SANDBOX_BARE_REMOTE}" "${MIRROR_REPO_PATH}" "${MIRROR_STATE_DIR}"

if [[ ! -d "${SANDBOX_BARE_REMOTE}/objects" ]]; then
  git init --bare "${SANDBOX_BARE_REMOTE}" >/dev/null
fi

if [[ ! -d "${MIRROR_REPO_PATH}/.git" ]]; then
  git init -b "${GITHUB_TARGET_BRANCH}" "${MIRROR_REPO_PATH}" >/dev/null
  git -C "${MIRROR_REPO_PATH}" config user.name "${MIRROR_AUTHOR_NAME}"
  git -C "${MIRROR_REPO_PATH}" config user.email "${MIRROR_AUTHOR_EMAIL}"
  printf "# Sandbox Mirror\n" > "${MIRROR_REPO_PATH}/README.md"
  git -C "${MIRROR_REPO_PATH}" add README.md
  git -C "${MIRROR_REPO_PATH}" commit -m "chore: init sandbox mirror" >/dev/null
  git -C "${MIRROR_REPO_PATH}" remote add origin "${SANDBOX_BARE_REMOTE}"
  git -C "${MIRROR_REPO_PATH}" push -u origin "${GITHUB_TARGET_BRANCH}" >/dev/null
fi

if [[ -n "${GITHUB_REMOTE_URL:-}" ]]; then
  if git -C "${MIRROR_REPO_PATH}" remote get-url sandbox-github >/dev/null 2>&1; then
    git -C "${MIRROR_REPO_PATH}" remote set-url sandbox-github "${GITHUB_REMOTE_URL}"
  else
    git -C "${MIRROR_REPO_PATH}" remote add sandbox-github "${GITHUB_REMOTE_URL}"
  fi
fi

echo "Sandbox ready at ${SANDBOX_ROOT}"