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

ensure_directory() {
  local var_name="$1"
  local target_dir="$2"
  local probe_dir="${target_dir}"

  if [[ "${target_dir}" != /* ]]; then
    echo "ERROR: ${var_name} must be an absolute path: ${target_dir}" >&2
    exit 1
  fi

  if ! mkdir -p "${target_dir}"; then
    while [[ ! -e "${probe_dir}" && "${probe_dir}" != "/" ]]; do
      probe_dir="$(dirname "${probe_dir}")"
    done
    echo "ERROR: cannot create ${var_name}='${target_dir}' (nearest existing path: '${probe_dir}', permissions: $(stat -c '%U:%G %a' "${probe_dir}" 2>/dev/null || echo 'unknown'))" >&2
    exit 1
  fi

  if [[ ! -w "${target_dir}" ]]; then
    echo "ERROR: ${var_name} is not writable: '${target_dir}' (owner: $(stat -c '%U:%G %a' "${target_dir}" 2>/dev/null || echo 'unknown'))" >&2
    exit 1
  fi
}

ensure_directory "SANDBOX_ROOT" "${SANDBOX_ROOT}"
ensure_directory "SANDBOX_BARE_REMOTE" "${SANDBOX_BARE_REMOTE}"
ensure_directory "MIRROR_REPO_PATH" "${MIRROR_REPO_PATH}"
ensure_directory "MIRROR_STATE_DIR" "${MIRROR_STATE_DIR}"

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