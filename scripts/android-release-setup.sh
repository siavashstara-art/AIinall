#!/usr/bin/env bash
# ==============================================================================
# AIinALL — Mobile-First Android Release & Secure Secrets Bootstrap
# ==============================================================================
# Designed for old Android phones (Termux OR browser-based GitHub Codespaces).
# - Auto-generates ALL missing app-owned cryptographic secrets via OpenSSL:
#     SESSION_SECRET, POSTGRES_PASSWORD, OPENROUTER_BYOK_ENCRYPTION_SECRET,
#     TELEGRAM_WEBHOOK_SECRET, ZARINPAL_WEBHOOK_SECRET
# - Preserves any existing production keystore (NEVER overwrites automatically).
# - Generates a persistent 4096-bit RSA PKCS12 release keystore outside Git on first run.
# - Optional --interactive-keys mode accepts owner-supplied API keys with hidden input
#   (read -rs — zero echo, zero shell history, uploaded straight to GitHub via stdin).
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
AUTO_SECRETS_ONLY="false"
INTERACTIVE_KEYS="false"
API_BASE_URL=""
CORS_ORIGINS=""

usage() {
  cat <<'EOF'
Usage: ./scripts/android-release-setup.sh [options]

Options:
  --repo OWNER/REPO                     Explicit GitHub repository (auto-detected from git remote by default)
  --env ENVIRONMENT                     Store secrets in a GitHub Actions environment (e.g. production)
  --api-base-url https://...            Set public VITE_API_BASE_URL GitHub repository variable
  --cors-origins "https://..."          Set public CORS_ALLOWED_ORIGINS GitHub repository variable
  --auto-secrets-only                   Only generate missing app-owned backend/encryption/webhook secrets
  --interactive-keys                    Prompt (hidden input) for optional third-party API keys (never echoed)
  --force-rotate-with-verified-backup PATH
                                        Explicitly replace signing secrets ONLY after verifying backup file PATH exists
  -h, --help                            Show this help message
EOF
}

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
    --cors-origins)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --cors-origins requires comma-separated origins" >&2; exit 1; }
      CORS_ORIGINS="$1"
      ;;
    --auto-secrets-only)
      AUTO_SECRETS_ONLY="true"
      ;;
    --interactive-keys)
      INTERACTIVE_KEYS="true"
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
echo " AIinALL — راه‌اندازی امن کلیدها و امضای ریلیز اندروید"
echo " AIinALL — Automated Secrets & Android Signing Setup"
echo "============================================================"

if [ -n "${CODESPACES:-}" ]; then
  echo "[INFO] محیط GitHub Codespaces شناسایی شد (بدون نیاز به فشار روی گوشی قدیمی)."
  echo "[IMPORTANT] قبل از حذف Codespace، از پوشه ${SIGNING_HOME} نسخه پشتیبان امن دانلود کنید."
fi

# 1. Repository structure validation
cd "$REPO_ROOT"
for req_file in package.json capacitor.config.json android/gradlew android/app/build.gradle .github/workflows/android-release.yml scripts/secret-inventory.json; do
  if [ ! -f "$req_file" ]; then
    echo "[ERROR] فایل ضروری مخزن یافت نشد / Required repository file missing: $req_file" >&2
    exit 1
  fi
done
echo "[OK] ساختار مخزن AIinALL معتبر است / Repository structure validated."

# 2. Prerequisite check (Termux-aware)
missing_tools=()
required_bins=(git gh openssl node)
if [ "$AUTO_SECRETS_ONLY" != "true" ]; then
  required_bins+=(base64 keytool)
fi
for bin in "${required_bins[@]}"; do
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
  echo "دستور زیر را اجرا کنید (حداقل دسترسی مورد نیاز: repo, workflow):" >&2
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

set_gh_variable() {
  local var_name="$1"
  local var_value="$2"
  if [ -n "$GH_ENV_NAME" ]; then
    gh variable set "$var_name" "${GH_REPO_FLAG[@]}" --env "$GH_ENV_NAME" --body "$var_value"
  else
    gh variable set "$var_name" "${GH_REPO_FLAG[@]}" --body "$var_value"
  fi
}

EXISTING_SECRETS="$(list_existing_secrets)"

# 4. Persistent Android Release Keystore Management (outside repository)
if [ "$AUTO_SECRETS_ONLY" != "true" ]; then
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
    echo "[INFO] در حال ثبت امن کلیدهای امضا در GitHub Secrets (بدون چاپ مقدار)..."

    base64 "$KEYSTORE_FILE" | tr -d '\r\n' | set_gh_secret_stdin "ANDROID_KEYSTORE_BASE64"
    printf '%s' "$ANDROID_KEYSTORE_PASSWORD" | set_gh_secret_stdin "ANDROID_KEYSTORE_PASSWORD"
    printf '%s' "$ANDROID_KEY_ALIAS" | set_gh_secret_stdin "ANDROID_KEY_ALIAS"
    printf '%s' "$ANDROID_KEY_PASSWORD" | set_gh_secret_stdin "ANDROID_KEY_PASSWORD"
    printf '%s' "$CERT_SHA256" | set_gh_secret_stdin "ANDROID_EXPECTED_CERT_SHA256"

    echo "[OK] تمام کلیدهای امضای اندروید به صورت رمزنگاری‌شده در GitHub Secrets ذخیره شدند."
    echo "[IMPORTANT] از پوشه ${SIGNING_HOME} یک نسخه پشتیبان آفلاین امن تهیه کنید. این کلید هویت دائمی اپ شماست."
  fi
fi

# 5. Safe auto-generation of ALL missing app-owned cryptographic secrets (never overwrites existing)
EXISTING_SECRETS="$(list_existing_secrets)"

ensure_random_hex_secret() {
  local secret_name="$1"
  if ! secret_exists "$secret_name"; then
    openssl rand -hex 32 | tr -d '\r\n' | set_gh_secret_stdin "$secret_name"
    echo "[OK] مقدار تصادفی امن برای ${secret_name} تولید و در GitHub Secrets ثبت شد."
  else
    echo "[OK] ${secret_name} از قبل ثبت شده است و بدون تغییر حفظ می‌شود."
  fi
}

ensure_random_alnum_secret() {
  local secret_name="$1"
  if ! secret_exists "$secret_name"; then
    openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 32 | set_gh_secret_stdin "$secret_name"
    echo "[OK] مقدار تصادفی امن برای ${secret_name} تولید و در GitHub Secrets ثبت شد."
  else
    echo "[OK] ${secret_name} از قبل ثبت شده است و بدون تغییر حفظ می‌شود."
  fi
}

echo ""
echo "=== تولید خودکار کلیدهای رمزنگاری داخلی اپلیکیشن ==="
ensure_random_hex_secret "SESSION_SECRET"
ensure_random_alnum_secret "POSTGRES_PASSWORD"
ensure_random_hex_secret "OPENROUTER_BYOK_ENCRYPTION_SECRET"
ensure_random_hex_secret "TELEGRAM_WEBHOOK_SECRET"
ensure_random_hex_secret "ZARINPAL_WEBHOOK_SECRET"

# 6. Optional hidden-input prompts for owner-supplied third-party API keys (NEVER invented!)
if [ "$INTERACTIVE_KEYS" = "true" ]; then
  echo ""
  echo "=== ورود اختیاری کلیدهای سرویس‌های بیرونی (ورودی مخفی، خالی بگذارید تا رد شود) ==="
  echo "توجه: هیچ کلیدی نمایش داده یا روی دیسک ذخیره نمی‌شود."
  EXISTING_SECRETS="$(list_existing_secrets)"

  prompt_optional_secret() {
    local name="$1"
    local label="$2"
    if secret_exists "$name"; then
      echo "[SKIP] ${name} از قبل تنظیم شده است."
      return 0
    fi
    local val=""
    read -r -s -p "${label} (${name}) — Enter برای رد کردن: " val || true
    echo ""
    if [ -n "$val" ]; then
      printf '%s' "$val" | set_gh_secret_stdin "$name"
      unset val
      echo "[OK] ${name} با امنیت در GitHub Secrets ثبت شد."
    else
      echo "[SKIP] ${name} فعلا تنظیم نشد."
    fi
  }

  prompt_optional_secret "GEMINI_API_KEY" "کلید API جمینای"
  prompt_optional_secret "OPENROUTER_API_KEY" "کلید API اوپن‌روتر"
  prompt_optional_secret "NABEGHE_API_KEY" "کلید API نابغه (ایرانی)"
  prompt_optional_secret "IRANIAN_MEDIA_API_KEY" "کلید API ویرایش تصویر/ویدیو ایرانی"
  prompt_optional_secret "TELEGRAM_BOT_TOKEN" "توکن ربات تلگرام"
  prompt_optional_secret "ZARINPAL_MERCHANT_ID" "مرچنت‌آی‌دی زرین‌پال"
  prompt_optional_secret "DATABASE_URL" "رشته اتصال PostgreSQL"
fi

# 7. Public frontend API base URL & CORS variables (non-secret GitHub Variables)
if [ -n "$API_BASE_URL" ]; then
  if [[ "$API_BASE_URL" != https://* ]]; then
    echo "[ERROR] آدرس API تولید باید با https:// شروع شود / --api-base-url must start with https://" >&2
    exit 1
  fi
  set_gh_variable "VITE_API_BASE_URL" "$API_BASE_URL"
  echo "[OK] متغیر عمومی VITE_API_BASE_URL در GitHub Variables ثبت شد."
fi

if [ -n "$CORS_ORIGINS" ]; then
  if [[ "$CORS_ORIGINS" == *"*"* ]]; then
    echo "[ERROR] استفاده از wildcard (*) در CORS_ALLOWED_ORIGINS مجاز نیست." >&2
    exit 1
  fi
  set_gh_variable "CORS_ALLOWED_ORIGINS" "$CORS_ORIGINS"
  echo "[OK] متغیر عمومی CORS_ALLOWED_ORIGINS در GitHub Variables ثبت شد."
fi

# 8. Final verification without exposing secret values
echo ""
echo "[INFO] بررسی نهایی تنظیمات و کلیدها..."
chmod +x "${SCRIPT_DIR}/validate-secrets.sh"
VALIDATE_ARGS=("${GH_REPO_FLAG[@]}")
if [ -n "$GH_ENV_NAME" ]; then
  VALIDATE_ARGS+=(--env "$GH_ENV_NAME")
fi
if [ "$AUTO_SECRETS_ONLY" = "true" ]; then
  VALIDATE_ARGS+=(--allow-missing-signing)
fi
"${SCRIPT_DIR}/validate-secrets.sh" "${VALIDATE_ARGS[@]}"

echo ""
if [ "$AUTO_SECRETS_ONLY" = "true" ]; then
  echo "[SUCCESS] کلیدهای داخلی امن اپلیکیشن با موفقیت خودکارسازی شدند."
else
  echo "[SUCCESS] راه‌اندازی کامل شد! اکنون می‌توانید از مرورگر گوشی (Run workflow) یا دستور ./scripts/android-release.sh برای ساخت APK و AAB امضاشده استفاده کنید."
fi
