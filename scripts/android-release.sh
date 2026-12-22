#!/usr/bin/env bash
# ==============================================================================
# AIinALL — One-Command Mobile Release Runner (Termux, Codespaces & Linux)
# ==============================================================================
# Triggers GitHub Actions Android Release build, streams live build progress,
# downloads verified APK + AAB + SHA256SUMS.txt, and verifies checksums.
# Never publishes to Google Play or Myket automatically.
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
WORKFLOW_FILE="android-release.yml"
VERSION_CODE=""
VERSION_NAME=""
CREATE_GH_RELEASE="false"
BUILD_MODE="release-signed"
RELEASE_NOTES=""
GH_REPO_FLAG=()
DOWNLOAD_DIR="${REPO_ROOT}/release-artifacts/latest"

usage() {
  cat <<'EOF'
Usage: ./scripts/android-release.sh [options]

Options:
  --version-code N         Override versionCode (must be strictly >= version in android/version.properties)
  --version-name X.Y.Z     Override versionName (SemVer, e.g. 1.0.1)
  --build-mode MODE        auto | debug-only | release-signed (default: release-signed)
  --github-release         Explicitly create a GitHub Release with signed APK, AAB & checksums
  --notes "TEXT"           Optional release notes (Persian or English)
  --repo OWNER/REPO        Explicit GitHub repository
  -h, --help               Show help
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --version-code)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --version-code requires an integer" >&2; exit 1; }
      VERSION_CODE="$1"
      ;;
    --version-name)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --version-name requires a SemVer string" >&2; exit 1; }
      VERSION_NAME="$1"
      ;;
    --build-mode)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --build-mode requires auto, debug-only, or release-signed" >&2; exit 1; }
      case "$1" in
        auto|debug-only|release-signed) BUILD_MODE="$1" ;;
        *) echo "[ERROR] Invalid --build-mode '$1'. Allowed: auto, debug-only, release-signed" >&2; exit 1 ;;
      esac
      ;;
    --github-release)
      CREATE_GH_RELEASE="true"
      ;;
    --notes)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --notes requires text" >&2; exit 1; }
      RELEASE_NOTES="$1"
      ;;
    --repo)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --repo requires OWNER/REPO" >&2; exit 1; }
      GH_REPO_FLAG=(-R "$1")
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

cd "$REPO_ROOT"

echo "============================================================"
echo " AIinALL — اجرای خودکار ساخت و امضای نسخه انتشار اندروید"
echo " AIinALL — Automated Android Release Pipeline (${BUILD_MODE})"
echo "============================================================"

# 1. Validate secrets & environment before triggering CI
chmod +x "${SCRIPT_DIR}/validate-secrets.sh"
if [ "$BUILD_MODE" = "release-signed" ]; then
  "${SCRIPT_DIR}/validate-secrets.sh" "${GH_REPO_FLAG[@]}"
else
  "${SCRIPT_DIR}/validate-secrets.sh" "${GH_REPO_FLAG[@]}" --allow-missing-signing
fi

# 2. Validate version numbers locally before triggering CI
CURRENT_CODE="$(grep -E '^VERSION_CODE=' android/version.properties | cut -d'=' -f2 | tr -d '[:space:]')"
CURRENT_NAME="$(grep -E '^VERSION_NAME=' android/version.properties | cut -d'=' -f2 | tr -d '[:space:]')"

TARGET_CODE="${VERSION_CODE:-$CURRENT_CODE}"
TARGET_NAME="${VERSION_NAME:-$CURRENT_NAME}"

if ! [[ "$TARGET_CODE" =~ ^[1-9][0-9]*$ ]]; then
  echo "[ERROR] شماره نسخه نامعتبر است / Invalid versionCode: $TARGET_CODE" >&2
  exit 1
fi
if [ "$TARGET_CODE" -lt "$CURRENT_CODE" ]; then
  echo "[ERROR] versionCode جدید ($TARGET_CODE) نمی‌تواند کمتر از نسخه فعلی ($CURRENT_CODE) باشد." >&2
  exit 1
fi
if ! [[ "$TARGET_NAME" =~ ^[0-9]+\.[0-9]+\.[0-9]+([+-][0-9A-Za-z.-]+)?$ ]]; then
  echo "[ERROR] فرمت versionName نامعتبر است / Invalid versionName: $TARGET_NAME" >&2
  exit 1
fi

echo "[INFO] نسخه هدف / Target release: v${TARGET_NAME} (versionCode=${TARGET_CODE}, mode=${BUILD_MODE})"
echo "[INFO] در حال ارسال درخواست ساخت به GitHub Actions..."

DISPATCH_ARGS=(
  workflow run "$WORKFLOW_FILE"
  "${GH_REPO_FLAG[@]}"
  -f "build_mode=${BUILD_MODE}"
  -f "version_code=${TARGET_CODE}"
  -f "version_name=${TARGET_NAME}"
  -f "create_github_release=${CREATE_GH_RELEASE}"
)
if [ -n "$RELEASE_NOTES" ]; then
  DISPATCH_ARGS+=(-f "release_notes=${RELEASE_NOTES}")
fi

gh "${DISPATCH_ARGS[@]}"

echo "[INFO] منتظر ثبت اجرای جدید در GitHub Actions..."
sleep 5

RUN_ID="$(gh run list "${GH_REPO_FLAG[@]}" --workflow "$WORKFLOW_FILE" --limit 1 --json databaseId --jq '.[0].databaseId')"
if [ -z "$RUN_ID" ]; then
  echo "[ERROR] شناسه اجرای GitHub Actions یافت نشد / Could not find triggered workflow run ID." >&2
  exit 1
fi

RUN_URL="$(gh run view "$RUN_ID" "${GH_REPO_FLAG[@]}" --json url --jq '.url')"
echo "[INFO] آدرس اجرای زنده / Live Workflow Run URL: ${RUN_URL}"
echo "[INFO] در حال رصد مراحل ساخت، تست و امضا..."

gh run watch "$RUN_ID" "${GH_REPO_FLAG[@]}" --exit-status

rm -rf "$DOWNLOAD_DIR"
mkdir -p "$DOWNLOAD_DIR"

if [ "$BUILD_MODE" = "debug-only" ]; then
  RUN_NUMBER="$(gh run view "$RUN_ID" "${GH_REPO_FLAG[@]}" --json number --jq '.number')"
  ARTIFACT_NAME="aiinall-android-debug-${RUN_NUMBER}"
  echo "[INFO] در حال دانلود فایل Debug APK (${ARTIFACT_NAME})..."
  gh run download "$RUN_ID" "${GH_REPO_FLAG[@]}" --name "$ARTIFACT_NAME" --dir "$DOWNLOAD_DIR"
  echo "[INFO] بررسی صحت SHA-256 فایل دانلودشده..."
  (cd "$DOWNLOAD_DIR" && sha256sum -c SHA256SUMS.txt)
  echo ""
  echo "[SUCCESS] فایل Debug APK آماده است (برای تست؛ نسخه انتشار امضاشده نیست):"
  ls -lh "$DOWNLOAD_DIR/app-debug.apk" "$DOWNLOAD_DIR/SHA256SUMS.txt"
else
  ARTIFACT_NAME="aiinall-android-release-v${TARGET_NAME}-b${TARGET_CODE}"
  if gh run download "$RUN_ID" "${GH_REPO_FLAG[@]}" --name "$ARTIFACT_NAME" --dir "$DOWNLOAD_DIR" 2>/dev/null; then
    echo "[INFO] بررسی صحت SHA-256 فایل‌های دانلودشده..."
    (cd "$DOWNLOAD_DIR" && sha256sum -c SHA256SUMS.txt)
    echo ""
    echo "[SUCCESS] فایل‌های نسخه انتشار امضاشده با موفقیت آماده و تایید شدند:"
    ls -lh "$DOWNLOAD_DIR/app-release.apk" "$DOWNLOAD_DIR/app-release.aab" "$DOWNLOAD_DIR/SHA256SUMS.txt" "$DOWNLOAD_DIR/release-metadata.json"
  elif [ "$BUILD_MODE" = "auto" ]; then
    RUN_NUMBER="$(gh run view "$RUN_ID" "${GH_REPO_FLAG[@]}" --json number --jq '.number')"
    DEBUG_ARTIFACT="aiinall-android-debug-${RUN_NUMBER}"
    echo "[WARN] کلیدهای امضای ریلیز ثبت نشده‌اند؛ دانلود Debug APK به جای نسخه امضاشده..."
    gh run download "$RUN_ID" "${GH_REPO_FLAG[@]}" --name "$DEBUG_ARTIFACT" --dir "$DOWNLOAD_DIR"
    (cd "$DOWNLOAD_DIR" && sha256sum -c SHA256SUMS.txt)
    echo "[SUCCESS] فایل Debug APK آماده است. برای دریافت APK و AAB امضاشده ابتدا ./scripts/android-release-setup.sh را اجرا کنید."
  else
    echo "[ERROR] دانلود بسته انتشار امضاشده ناموفق بود: ${ARTIFACT_NAME}" >&2
    exit 1
  fi
fi

echo "مسیر ذخیره / Saved to: ${DOWNLOAD_DIR}"
echo "لینک اجرا / Run URL: ${RUN_URL}"
