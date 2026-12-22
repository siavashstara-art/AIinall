#!/usr/bin/env bash
# ==============================================================================
# AIinALL — GitHub Secrets & Environment Boundary Validator
# ==============================================================================
# Dynamically reads scripts/secret-inventory.json and verifies which secret and
# variable NAMES exist in GitHub without ever printing or inspecting values.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
INVENTORY_FILE="${REPO_ROOT}/scripts/secret-inventory.json"
GH_ENV_NAME=""
GH_REPO_FLAG=()
LOCAL_ONLY="false"
ALLOW_MISSING_SIGNING="false"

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
    --allow-missing-signing)
      ALLOW_MISSING_SIGNING="true"
      ;;
    -h|--help)
      echo "Usage: ./scripts/validate-secrets.sh [--repo OWNER/REPO] [--env ENVIRONMENT] [--local-only] [--allow-missing-signing]"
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

# 1. Always validate local environment templates, inventory & VITE_ secret boundaries
node scripts/validate-env.mjs --mode=ci-build

if [ "$LOCAL_ONLY" = "true" ]; then
  echo "[OK] اعتبارسنجی محلی متغیرها و مرز امنیتی با موفقیت انجام شد / Local validation passed."
  exit 0
fi

# 2. Verify GitHub CLI & configured secret/variable names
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
  EXISTING_VARS="$(gh variable list "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME" --json name --jq '.[].name')"
else
  EXISTING_SECRETS="$(gh secret list "${GH_REPO_FLAG[@]}" --json name --jq '.[].name')"
  EXISTING_VARS="$(gh variable list "${GH_REPO_FLAG[@]}" --json name --jq '.[].name')"
fi

has_line() {
  local haystack="$1"
  local needle="$2"
  printf '%s\n' "$haystack" | grep -Fxq "$needle"
}

read_inventory_group() {
  local mode="$1"
  node -e '
    const fs = require("node:fs");
    const inv = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const mode = process.argv[2];
    const items = inv.variables.filter((v) => {
      if (mode === "android_required") return v.storage === "github_secret" && v.requiredFor.includes("android-release");
      if (mode === "auto_secrets") return v.storage === "github_secret" && v.autoGeneratable === true && !v.requiredFor.includes("android-release");
      if (mode === "owner_secrets") return v.storage === "github_secret" && v.autoGeneratable === false;
      if (mode === "public_vars") return v.storage === "github_variable";
      return false;
    });
    for (const item of items) console.log(item.name);
  ' "$INVENTORY_FILE" "$mode"
}

missing_required=()
echo "=== کلیدهای الزامی امضای اندروید / Mandatory Android Release Signing Secrets ==="
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if has_line "$EXISTING_SECRETS" "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [MISSING] $name"
    missing_required+=("$name")
  fi
done < <(read_inventory_group "android_required")

echo "=== کلیدهای خودکار امن اپلیکیشن / Auto-Generatable App Secrets ==="
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if has_line "$EXISTING_SECRETS" "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [UNSET]   $name (run android-release-setup.sh to auto-generate safely)"
  fi
done < <(read_inventory_group "auto_secrets")

echo "=== کلیدهای اختیاری سرویس‌های بیرونی / Owner-Supplied Third-Party Secrets ==="
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if has_line "$EXISTING_SECRETS" "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [UNSET]   $name (optional; owner-supplied only)"
  fi
done < <(read_inventory_group "owner_secrets")

echo "=== متغیرهای عمومی گیت‌هاب / Public GitHub Variables ==="
while IFS= read -r name; do
  [ -n "$name" ] || continue
  if has_line "$EXISTING_VARS" "$name"; then
    echo "  [SET]     $name"
  else
    echo "  [UNSET]   $name (public variable)"
  fi
done < <(read_inventory_group "public_vars")

if [ "${#missing_required[@]}" -gt 0 ] && [ "$ALLOW_MISSING_SIGNING" != "true" ]; then
  echo "[FAIL] کلیدهای الزامی زیر در گیت‌هاب ثبت نشده‌اند / Missing mandatory GitHub Secrets: ${missing_required[*]}" >&2
  echo "اجرا کنید / Run: ./scripts/android-release-setup.sh" >&2
  exit 1
fi

if [ "${#missing_required[@]}" -gt 0 ]; then
  echo "[WARN] کلیدهای امضای ریلیز هنوز ثبت نشده‌اند (فقط بیلد Debug فعال است): ${missing_required[*]}"
else
  echo "[OK] تمام کلیدهای الزامی انتشار اندروید تایید شدند (بدون افشای مقدار) / All mandatory release secrets verified."
fi
