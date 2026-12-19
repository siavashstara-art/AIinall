#!/usr/bin/env bash
# ==============================================================================
# AIinALL — Mobile-First Termux Android Release & Secure Secrets Bootstrap
# ==============================================================================
# Safe for Android phones running Termux.
# - Detects missing prerequisites and prints exact Termux pkg install command.
# - Preserves any existing production keystore (NEVER overwrites automatically).
# - Generates a persistent 4096-bit RSA PKCS12 release keystore outside Git on first run.
# - Uploads required Android signing secrets via authenticated GitHub CLI (stdin only).
# - Never prints secret values, never invents third-party API keys, never uses "|| true".
# ==============================================================================

set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
SIGNING_HOME="${AIINALL_SIGNING_HOME:-${HOME}/.aiinall-signing}"
KEYSTORE_FILE="${SIGNING_HOME}/aiinall-release.keystore"
META_FILE="${SIGNING_HOME}/keystore-identity.meta"
CRED_FILE="${SIGNING_HOME}/keystore-credentials.env"
DEFAULT_ALIAS="aiinall-release"
GH_ENV_NAME=""
GH_REPO_FLAG=()
FORCE_ROTATE="false"
BACKUP_PATH=""

usage() {
  cat <<'EOF'
Usage: ./scripts/android-release-setup.sh [options]

Options:
  --repo OWNER/REPO                     Explicit GitHub repository (auto-detected from git remote by default)
  --env ENVIRONMENT                     Store secrets in a GitHub Actions environment (e.g. production)
  --api-base-url https://...            Set public VITE_API_BASE_URL GitHub repository variable
  --force-rotate-with-verified-backup PATH
                                        Explicitly replace signing secrets ONLY after verifying backup file PATH exists
  -h, --help                            Show this help message
EOF
}

API_BASE_URL=""
while [ $# -gt 0 ]; do
  case "$1" in
    --repo)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --repo requires OWNER/REPO" >&2; exit 1; }
      GH_REPO_FLAG=(-R "$1")
      ;;
    --env)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --env requires an environment name" >&2; exit 1; }
      GH_ENV_NAME="$1"
      ;;
    --api-base-url)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --api-base-url requires an HTTPS URL" >&2; exit 1; }
      API_BASE_URL="$1"
      ;;
    --force-rotate-with-verified-backup)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --force-rotate-with-verified-backup requires a verified backup path" >&2; exit 1; }
      FORCE_ROTATE="true"
      BACKUP_PATH="$1"
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

echo "============================================================"
echo " AIinALL — راه‌اندازی امن انتشار اندروید و کلیدهای گیت‌هاب"
echo " AIinALL — Android Release & Secure Secrets Bootstrap"
echo "============================================================"

# 1. Repository structure validation
cd "$REPO_ROOT"
for req_file in package.json capacitor.config.json android/gradlew android/app/build.gradle .github/workflows/android-release.yml; do
  if [ ! -f "$req_file" ]; then
    echo "[ERROR] فایل ضروری مخزن یافت نشد / Required repository file missing: $req_file" >&2
    exit 1
  fi
done
echo "[OK] ساختار مخزن AIinALL معتبر است / Repository structure validated."

# 2. Prerequisite check (Termux-aware)
missing_tools=()
for bin in git gh openssl base64 keytool node; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    missing_tools+=("$bin")
  fi
done

if [ "${#missing_tools[@]}" -gt 0 ]; then
  echo "[ERROR] ابزارهای پیش‌نیاز نصب نیستند / Missing required tools: ${missing_tools[*]}" >&2
  if [ -n "${PREFIX:-}" ] && command -v pkg >/dev/null 2>&1; then
    echo "" >&2
    echo "در Termux دستور زیر را کپی و اجرا کنید:" >&2
    echo "  pkg update -y && pkg install -y git gh openjdk-21 openssl-tool nodejs-lts coreutils" >&2
  else
    echo "Please install: ${missing_tools[*]}" >&2
  fi
  exit 1
fi
echo "[OK] پیش‌نیازها نصب هستند / All required tools detected."

# 3. GitHub CLI authentication & narrow-scope permission check
if ! gh auth status >/dev/null 2>&1; then
  echo "[ERROR] احراز هویت GitHub CLI انجام نشده است / GitHub CLI is not authenticated." >&2
  echo "دستور زیر را در Termux اجرا کنید (حداقل دسترسی مورد نیاز: repo, workflow):" >&2
  echo "  gh auth login --web --scopes \"repo,workflow\"" >&2
  exit 1
fi

if [ "${#GH_REPO_FLAG[@]}" -eq 0 ]; then
  if ! gh repo view --json nameWithOwner >/dev/null 2>&1; then
    echo "[ERROR] مخزن گیت‌هاب از مسیر فعلی تشخیص داده نشد. با --repo OWNER/REPO اجرا کنید." >&2
    exit 1
  fi
fi
echo "[OK] اتصال احراز هویت شده به GitHub CLI تایید شد / Authenticated GitHub CLI ready."

# Helper to query existing GitHub secret names (never values)
list_existing_secrets() {
  if [ -n "$GH_ENV_NAME" ]; then
    gh secret list "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME" --json name --jq '.[].name'
  else
    gh secret list "${GH_REPO_FLAG[@]}" --json name --jq '.[].name'
  fi
}

secret_exists() {
  local target="$1"
  printf '%s\n' "$EXISTING_SECRETS" | grep -Fxq "$target"
}

set_gh_secret_stdin() {
  local secret_name="$1"
  if [ -n "$GH_ENV_NAME" ]; then
    gh secret set "$secret_name" "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME"
  else
    gh secret set "$secret_name" "${GH_REPO_FLAG[@]}"
  fi
}

EXISTING_SECRETS="$(list_existing_secrets)"

# 4. Persistent Android Release Keystore Management (outside repository)
mkdir -p "$SIGNING_HOME"
chmod 700 "$SIGNING_HOME"

if secret_exists "ANDROID_KEYSTORE_BASE64" && [ "$FORCE_ROTATE" != "true" ]; then
  echo "[OK] کلید امضای انتشار (ANDROID_KEYSTORE_BASE64) از قبل در گیت‌هاب ثبت شده است و بدون تغییر حفظ می‌شود."
  echo "[OK] Existing production ANDROID_KEYSTORE_BASE64 detected on GitHub — preserving signing identity."
else
  if [ "$FORCE_ROTATE" = "true" ]; then
    if [ ! -s "$BACKUP_PATH" ]; then
      echo "[ERROR] فایل پشتیبان تاییدشده برای چرخش کلید یافت نشد: $BACKUP_PATH" >&2
      exit 1
    fi
    echo "[INFO] Verified backup confirmed at $BACKUP_PATH; proceeding with authorized keystore update."
  fi

  if [ -f "$KEYSTORE_FILE" ] && [ -f "$CRED_FILE" ]; then
    echo "[OK] کلید امضای محلی قبلی یافت شد و حفظ می‌شود / Preserving existing local keystore: $KEYSTORE_FILE"
    # shellcheck disable=SC1090
    source "$CRED_FILE"
  elif [ -f "$KEYSTORE_FILE" ]; then
    echo "[ERROR] فایل کلید در $KEYSTORE_FILE وجود دارد اما فایل اطلاعات محلی $CRED_FILE یافت نشد." >&2
    echo "برای جلوگیری از حذف ناخواسته هویت امضا، عملیات متوقف شد." >&2
    exit 1
  else
    echo "[INFO] ایجاد کلید امضای جدید انتشار اندروید (RSA 4096-bit PKCS12) برای اولین بار..."
    ANDROID_KEY_ALIAS="$DEFAULT_ALIAS"
    ANDROID_KEYSTORE_PASSWORD="$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 32)"
    ANDROID_KEY_PASSWORD="$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 32)"

    keytool -genkeypair \
      -v \
      -storetype PKCS12 \
      -keystore "$KEYSTORE_FILE" \
      -alias "$ANDROID_KEY_ALIAS" \
      -keyalg RSA \
      -keysize 4096 \
      -validity 10000 \
      -dname "CN=AIinALL Release, OU=Mobile Engineering, O=AIinALL, L=Tehran, C=IR" \
      -storepass "$ANDROID_KEYSTORE_PASSWORD" \
      -keypass "$ANDROID_KEY_PASSWORD" >/dev/null 2>&1

    chmod 600 "$KEYSTORE_FILE"
    {
      printf 'ANDROID_KEY_ALIAS=%q\n' "$ANDROID_KEY_ALIAS"
      printf 'ANDROID_KEYSTORE_PASSWORD=%q\n' "$ANDROID_KEYSTORE_PASSWORD"
      printf 'ANDROID_KEY_PASSWORD=%q\n' "$ANDROID_KEY_PASSWORD"
    } > "$CRED_FILE"
    chmod 600 "$CRED_FILE"
    echo "[OK] کلید امضای انتشار با موفقیت ایجاد شد (مسیر امن خارج از مخزن: $KEYSTORE_FILE)."
  fi

  # Extract SHA-256 certificate fingerprint (public metadata, safe to display & pin)
  CERT_SHA256="$(
    keytool -list -v \
      -keystore "$KEYSTORE_FILE" \
      -alias "$ANDROID_KEY_ALIAS" \
      -storepass "$ANDROID_KEYSTORE_PASSWORD" \
      | awk '/SHA256:/ {print $2; exit}'
  )"
  if [ -z "$CERT_SHA256" ]; then
    echo "[ERROR] استخراج اثرانگشت SHA-256 گواهی کلید ناموفق بود / Failed to read keystore SHA-256 fingerprint." >&2
    exit 1
  fi

  {
    echo "KEY_ALIAS=${ANDROID_KEY_ALIAS}"
    echo "CERT_SHA256=${CERT_SHA256}"
    echo "KEYSTORE_PATH=${KEYSTORE_FILE}"
  } > "$META_FILE"
  chmod 600 "$META_FILE"

  echo "[INFO] اثرانگشت گواهی امضا (Certificate SHA-256): ${CERT_SHA256}"
  echo "[INFO] در حال ثبت امن کلیدها در GitHub Secrets (بدون چاپ مقدار)..."

  base64 "$KEYSTORE_FILE" | tr -d '\r\n' | set_gh_secret_stdin "ANDROID_KEYSTORE_BASE64"
  printf '%s' "$ANDROID_KEYSTORE_PASSWORD" | set_gh_secret_stdin "ANDROID_KEYSTORE_PASSWORD"
  printf '%s' "$ANDROID_KEY_ALIAS" | set_gh_secret_stdin "ANDROID_KEY_ALIAS"
  printf '%s' "$ANDROID_KEY_PASSWORD" | set_gh_secret_stdin "ANDROID_KEY_PASSWORD"
  printf '%s' "$CERT_SHA256" | set_gh_secret_stdin "ANDROID_EXPECTED_CERT_SHA256"

  echo "[OK] تمام کلیدهای امضای اندروید به صورت رمزنگاری‌شده در GitHub Secrets ذخیره شدند."
  echo "[IMPORTANT] از پوشه ${SIGNING_HOME} یک نسخه پشتیبان آفلاین امن تهیه کنید. این کلید هویت دائمی اپ شماست."
fi

# 5. Safe auto-generation of app-owned backend secret ONLY if missing (never overwrites existing)
EXISTING_SECRETS="$(list_existing_secrets)"
if ! secret_exists "SESSION_SECRET"; then
  openssl rand -hex 32 | tr -d '\r\n' | set_gh_secret_stdin "SESSION_SECRET"
  echo "[OK] مقدار تصادفی امن برای SESSION_SECRET تولید و در GitHub Secrets ثبت شد."
else
  echo "[OK] SESSION_SECRET از قبل ثبت شده است و حفظ می‌شود."
fi

# 6. Public frontend API base URL variable (non-secret GitHub Variable)
if [ -n "$API_BASE_URL" ]; then
  if [[ "$API_BASE_URL" != https://* ]]; then
    echo "[ERROR] آدرس API تولید باید با https:// شروع شود / --api-base-url must start with https://" >&2
    exit 1
  fi
  gh variable set VITE_API_BASE_URL "${GH_REPO_FLAG[@]}" --body "$API_BASE_URL"
  echo "[OK] متغیر عمومی VITE_API_BASE_URL در GitHub Variables ثبت شد."
fi

# 7. Final verification without exposing secret values
echo ""
echo "[INFO] بررسی نهایی تنظیمات و کلیدها..."
chmod +x "${SCRIPT_DIR}/validate-secrets.sh"
if [ -n "$GH_ENV_NAME" ]; then
  "${SCRIPT_DIR}/validate-secrets.sh" "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME"
else
  "${SCRIPT_DIR}/validate-secrets.sh" "${GH_REPO_FLAG[@]}"
fi

echo ""
echo "[SUCCESS] راه‌اندازی با موفقیت کامل شد! اکنون می‌توانید ./scripts/android-release.sh را برای ساخت APK و AAB اجرا کنید."
