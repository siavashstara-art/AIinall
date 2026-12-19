#!/usr/bin/env bash
# ==============================================================================
# AIinALL — GitHub Secrets & Environment Boundary Validator
# ==============================================================================
# Verifies that all required Android release secret NAMES exist in GitHub
# without ever printing or inspecting secret values.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
GH_ENV_NAME=""
GH_REPO_FLAG=()
LOCAL_ONLY="false"

while [ $# -gt 0 ]; do
  case "$1" in
    -R|--repo)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --repo requires OWNER/REPO" >&2; exit 1; }
      GH_REPO_FLAG=(-R "$1")
      ;;
    --env)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --env requires an environment name" >&2; exit 1; }
      GH_ENV_NAME="$1"
      ;;
    --local-only)
      LOCAL_ONLY="true"
      ;;
    -h|--help)
      echo "Usage: ./scripts/validate-secrets.sh [--repo OWNER/REPO] [--env ENVIRONMENT] [--local-only]"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown argument: $1" >&2
      exit 1
      ;;
  esac
  shift
done

cd "$REPO_ROOT"

# 1. Always validate local environment templates & VITE_ secret boundaries
node scripts/validate-env.mjs --mode=ci-build

if [ "$LOCAL_ONLY" = "true" ]; then
  echo "[OK] اعتبارسنجی محلی متغیرها و مرز امنیتی با موفقیت انجام شد / Local validation passed."
  exit 0
fi

# 2. Verify GitHub CLI & configured secret names
if ! command -v gh >/dev/null 2>&1; then
  echo "[ERROR] GitHub CLI (gh) نصب نیست / GitHub CLI is required to verify GitHub Secrets." >&2
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "[ERROR] احراز هویت GitHub CLI انجام نشده است. اجرا کنید: gh auth login --web --scopes \"repo,workflow\"" >&2
  exit 1
fi

if [ -n "$GH_ENV_NAME" ]; then
  EXISTING_SECRETS="$(gh secret list "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME" --json name --jq '.[].name')"
else
  EXISTING_SECRETS="$(gh secret list "${GH_REPO_FLAG[@]}" --json name --jq '.[].name')"
fi

has_secret() {
  printf '%s\n' "$EXISTING_SECRETS" | grep -Fxq "$1"
}

REQUIRED_ANDROID_SECRETS=(
  "ANDROID_KEYSTORE_BASE64"
  "ANDROID_KEYSTORE_PASSWORD"
  "ANDROID_KEY_ALIAS"
  "ANDROID_KEY_PASSWORD"
)

OPTIONAL_RECOMMENDED_SECRETS=(
  "ANDROID_EXPECTED_CERT_SHA256"
  "SESSION_SECRET"
  "DATABASE_URL"
  "GEMINI_API_KEY"
)

missing_required=()
echo "=== وضعیت کلیدهای الزامی انتشار اندروید / Mandatory Android Release Secrets ==="
for name in "${REQUIRED_ANDROID_SECRETS[@]}"; do
  if has_secret "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [MISSING] $name"
    missing_required+=("$name")
  fi
done

echo "=== وضعیت کلیدهای اختیاری و بک‌اند / Optional & Backend Secrets ==="
for name in "${OPTIONAL_RECOMMENDED_SECRETS[@]}"; do
  if has_secret "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [UNSET]   $name (optional for APK/AAB signing; configure when deploying backend/AI services)"
  fi
done

if [ "${#missing_required[@]}" -gt 0 ]; then
  echo "[FAIL] کلیدهای الزامی زیر در گیت‌هاب ثبت نشده‌اند / Missing mandatory GitHub Secrets: ${missing_required[*]}" >&2
  echo "اجرا کنید / Run: ./scripts/android-release-setup.sh" >&2
  exit 1
fi

echo "[OK] تمام کلیدهای الزامی انتشار اندروید تایید شدند (بدون افشای مقدار) / All mandatory release secrets verified."
