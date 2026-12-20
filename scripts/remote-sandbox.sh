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
: "${MIRROR_REPO_PATH:?Missing MIRROR_REPO_PATH}"
: "${MIRROR_STATE_DIR:?Missing MIRROR_STATE_DIR}"
: "${MIRROR_AUTHOR_NAME:=bracodev-sandbox}"
: "${MIRROR_AUTHOR_EMAIL:=brayan262@gmail.com}"
: "${GITHUB_REMOTE_URL:?Missing GITHUB_REMOTE_URL}"
: "${GITHUB_TARGET_BRANCH:=main}"
: "${GITHUB_REPO_FULL_NAME:?Missing GITHUB_REPO_FULL_NAME}"

echo "Validating remote repository: ${GITHUB_REMOTE_URL}"
if ! git ls-remote "${GITHUB_REMOTE_URL}" >/dev/null 2>&1; then
  echo "ERROR: remote repository is not reachable or does not exist: ${GITHUB_REMOTE_URL}" >&2
  exit 1
fi

ORIGINAL_REMOTE_SHA="$(git ls-remote "${GITHUB_REMOTE_URL}" "refs/heads/${GITHUB_TARGET_BRANCH}" | awk '{print $1}')"

rm -rf "${SANDBOX_ROOT}"
mkdir -p "${MIRROR_REPO_PATH}" "${MIRROR_STATE_DIR}"

git init -b "${GITHUB_TARGET_BRANCH}" "${MIRROR_REPO_PATH}" >/dev/null
git -C "${MIRROR_REPO_PATH}" config user.name "${MIRROR_AUTHOR_NAME}"
git -C "${MIRROR_REPO_PATH}" config user.email "${MIRROR_AUTHOR_EMAIL}"
git -C "${MIRROR_REPO_PATH}" remote add origin "${GITHUB_REMOTE_URL}"

printf "# Remote Sandbox Verification\n" > "${MIRROR_REPO_PATH}/README.md"
git -C "${MIRROR_REPO_PATH}" add README.md
git -C "${MIRROR_REPO_PATH}" commit -m "test(sandbox): initial verification commit" >/dev/null
git -C "${MIRROR_REPO_PATH}" commit --allow-empty -m "test(sandbox): verify empty commit push" >/dev/null

LOCAL_HEAD_SHA="$(git -C "${MIRROR_REPO_PATH}" rev-parse HEAD)"

echo "Pushing verification commits to ${GITHUB_TARGET_BRANCH}..."
git -C "${MIRROR_REPO_PATH}" push --force -u origin "${GITHUB_TARGET_BRANCH}" >/dev/null

REMOTE_HEAD_SHA="$(git ls-remote "${GITHUB_REMOTE_URL}" "refs/heads/${GITHUB_TARGET_BRANCH}" | awk '{print $1}')"

if [[ "${LOCAL_HEAD_SHA}" != "${REMOTE_HEAD_SHA}" ]]; then
  echo "ERROR: verification failed (local=${LOCAL_HEAD_SHA}, remote=${REMOTE_HEAD_SHA})" >&2
  rm -rf "${SANDBOX_ROOT}"
  exit 1
fi

echo "SUCCESS: remote branch ${GITHUB_TARGET_BRANCH} matches local commit ${LOCAL_HEAD_SHA}"

echo "Cleaning up remote changes..."
if [[ -n "${ORIGINAL_REMOTE_SHA}" ]]; then
  git -C "${MIRROR_REPO_PATH}" fetch origin "${GITHUB_TARGET_BRANCH}" >/dev/null 2>&1 || true
  git -C "${MIRROR_REPO_PATH}" push --force origin "${ORIGINAL_REMOTE_SHA}:refs/heads/${GITHUB_TARGET_BRANCH}" >/dev/null 2>&1 || true
  echo "Restored ${GITHUB_TARGET_BRANCH} to previous SHA: ${ORIGINAL_REMOTE_SHA}"
else
  git -C "${MIRROR_REPO_PATH}" push origin --delete "${GITHUB_TARGET_BRANCH}" >/dev/null 2>&1 || true
  echo "Removed temporary branch ${GITHUB_TARGET_BRANCH} from remote."
fi

rm -rf "${SANDBOX_ROOT}"
echo "Local sandbox removed: ${SANDBOX_ROOT}"

read -r -p "Do you want to delete the GitHub repository ${GITHUB_REPO_FULL_NAME}? [y/N]: " DELETE_CONFIRM
if [[ "${DELETE_CONFIRM}" =~ ^[Yy]$ ]]; then
  if command -v gh >/dev/null 2>&1; then
    gh repo delete "${GITHUB_REPO_FULL_NAME}" --yes
    echo "Deleted GitHub repository: ${GITHUB_REPO_FULL_NAME}"
  else
    echo "ERROR: gh CLI is not installed. Delete ${GITHUB_REPO_FULL_NAME} manually from GitHub." >&2
    exit 1
  fi
else
  echo "Kept GitHub repository: ${GITHUB_REPO_FULL_NAME}"
fi