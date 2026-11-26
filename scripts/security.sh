#!/usr/bin/env bash
# Security checks, the same locally (`pnpm security`) and in CI. Semgrep and gitleaks run in Docker.
# Usage: scripts/security.sh [audit|semgrep|secrets]   (no argument runs all three)
set -euo pipefail

# In a git worktree, .git is a file pointing at the main repository. Mount that repository at the
# same path inside the containers, so Semgrep and gitleaks can read git.
GIT_COMMON="$(cd "$(git rev-parse --git-common-dir)" && pwd)"

SEMGREP_IMAGE="semgrep/semgrep:1.186.0"
GITLEAKS_IMAGE="zricethezav/gitleaks:v8.30.0"

audit() {
  # Any advisory in production dependencies fails. In dev tools, high or critical fails.
  pnpm audit --prod
  pnpm audit --audit-level high
}

semgrep() {
  # Static scan with OWASP Top 10 rules, plus TypeScript, Next.js, secrets, JWT and workflow rules.
  docker run --rm -v "$PWD:/src" -v "$GIT_COMMON:$GIT_COMMON" -w /src "$SEMGREP_IMAGE" semgrep scan \
    --config p/owasp-top-ten --config p/typescript --config p/nextjs \
    --config p/secrets --config p/jwt --config p/github-actions \
    --error --metrics=off --quiet
}

secrets() {
  # Every commit in this branch's history.
  docker run --rm -v "$PWD:/repo" -v "$GIT_COMMON:$GIT_COMMON" "$GITLEAKS_IMAGE" git /repo --redact --no-banner
}

case "${1:-all}" in
  audit) audit ;;
  semgrep) semgrep ;;
  secrets) secrets ;;
  all) audit && semgrep && secrets ;;
  *) echo "Usage: scripts/security.sh [audit|semgrep|secrets]" >&2; exit 1 ;;
esac
