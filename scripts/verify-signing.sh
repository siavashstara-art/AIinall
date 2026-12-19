#!/usr/bin/env bash
# ==============================================================================
# AIinALL — Cryptographic APK & AAB Release Signature Verifier
# ==============================================================================
# Verifies:
#   1. APK v2/v3 cryptographic signature via Android SDK apksigner
#   2. AAB cryptographic signature via JDK jarsigner
#   3. Signing certificate SHA-256 identity match between APK and AAB
#   4. Signing certificate SHA-256 identity match against ANDROID_EXPECTED_CERT_SHA256
# Never uses "|| true" or suppresses verification failures.
# ==============================================================================

set -euo pipefail

APK_PATH=""
AAB_PATH=""
EXPECTED_SHA256="${ANDROID_EXPECTED_CERT_SHA256:-}"
PRINT_SHA256_ONLY="false"

while [ $# -gt 0 ]; do
  case "$1" in
    --apk)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --apk requires a file path" >&2; exit 1; }
      APK_PATH="$1"
      ;;
    --aab)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --aab requires a file path" >&2; exit 1; }
      AAB_PATH="$1"
      ;;
    --expected-sha256)
      shift
      [ $# -gt 0 ] || { echo "[ERROR] --expected-sha256 requires a SHA-256 fingerprint" >&2; exit 1; }
      EXPECTED_SHA256="$1"
      ;;
    --print-sha256)
      PRINT_SHA256_ONLY="true"
      ;;
    -h|--help)
      echo "Usage: ./scripts/verify-signing.sh [--apk path/to/app-release.apk] [--aab path/to/app-release.aab] [--expected-sha256 HEX] [--print-sha256]"
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown option: $1" >&2
      exit 1
      ;;
  esac
  shift
done

if [ -z "$APK_PATH" ] && [ -z "$AAB_PATH" ]; then
  echo "[ERROR] At least one of --apk or --aab must be specified." >&2
  exit 1
fi

log() {
  if [ "$PRINT_SHA256_ONLY" = "true" ]; then
    echo "$*" >&2
  else
    echo "$*"
  fi
}

normalize_hex() {
  printf '%s' "$1" | tr '[:lower:]' '[:upper:]' | tr -cd '0-9A-F'
}

format_colon_sha256() {
  local raw
  raw="$(normalize_hex "$1")"
  printf '%s' "$raw" | sed 's/../&:/g; s/:$//'
}

find_apksigner() {
  if command -v apksigner >/dev/null 2>&1; then
    command -v apksigner
    return 0
  fi
  local sdk_root="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  if [ -n "$sdk_root" ] && [ -d "${sdk_root}/build-tools" ]; then
    local candidate
    candidate="$(find "${sdk_root}/build-tools" -maxdepth 2 -type f -name apksigner | sort -V | tail -n 1)"
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  fi
  return 1
}

APK_SHA256_NORM=""
AAB_SHA256_NORM=""

# 1. Verify APK signature with apksigner
if [ -n "$APK_PATH" ]; then
  if [ ! -s "$APK_PATH" ]; then
    echo "[ERROR] APK file missing or empty: $APK_PATH" >&2
    exit 1
  fi
  APKSIGNER_BIN="$(find_apksigner)" || {
    echo "[ERROR] apksigner not found in PATH or ANDROID_HOME/build-tools." >&2
    exit 1
  }

  log "[INFO] Verifying APK signature with $APKSIGNER_BIN..."
  APK_VERIFY_OUT="$("$APKSIGNER_BIN" verify --verbose --print-certs "$APK_PATH")"
  log "$APK_VERIFY_OUT"

  if ! printf '%s\n' "$APK_VERIFY_OUT" | grep -Eq 'Verified using v2 scheme \(APK Signature Scheme v2\): true'; then
    echo "[ERROR] APK is missing required APK Signature Scheme v2 verification." >&2
    exit 1
  fi

  if printf '%s\n' "$APK_VERIFY_OUT" | grep -Eiq 'CN=Android Debug|O=Android, C=US'; then
    echo "[ERROR] APK is signed with an Android Debug certificate! Debug-signed APKs are strictly rejected for production release." >&2
    exit 1
  fi

  APK_SHA256_RAW="$(printf '%s\n' "$APK_VERIFY_OUT" | awk '/Signer #1 certificate SHA-256 digest:/ {print $NF; exit}')"
  APK_SHA256_NORM="$(normalize_hex "$APK_SHA256_RAW")"
  if [ "${#APK_SHA256_NORM}" -ne 64 ]; then
    echo "[ERROR] Failed to extract valid 64-hex SHA-256 certificate digest from APK." >&2
    exit 1
  fi
  log "[OK] APK signature verified. Certificate SHA-256: $(format_colon_sha256 "$APK_SHA256_NORM")"
fi

# 2. Verify AAB signature with jarsigner + keytool
if [ -n "$AAB_PATH" ]; then
  if [ ! -s "$AAB_PATH" ]; then
    echo "[ERROR] AAB file missing or empty: $AAB_PATH" >&2
    exit 1
  fi
  for bin in jarsigner keytool; do
    if ! command -v "$bin" >/dev/null 2>&1; then
      echo "[ERROR] Required JDK tool not found: $bin" >&2
      exit 1
    fi
  done

  log "[INFO] Verifying AAB signature with jarsigner..."
  AAB_VERIFY_OUT="$(jarsigner -verify -strict -verbose -certs "$AAB_PATH")"
  if ! printf '%s\n' "$AAB_VERIFY_OUT" | grep -Fq 'jar verified.'; then
    echo "[ERROR] AAB jarsigner verification did not report 'jar verified.'." >&2
    exit 1
  fi

  AAB_CERT_OUT="$(keytool -printcert -jarfile "$AAB_PATH")"
  if printf '%s\n' "$AAB_CERT_OUT" | grep -Eiq 'CN=Android Debug'; then
    echo "[ERROR] AAB is signed with an Android Debug certificate! Debug-signed AABs are strictly rejected for production release." >&2
    exit 1
  fi
  AAB_SHA256_RAW="$(printf '%s\n' "$AAB_CERT_OUT" | awk '/SHA256:/ {print $2; exit}')"
  AAB_SHA256_NORM="$(normalize_hex "$AAB_SHA256_RAW")"
  if [ "${#AAB_SHA256_NORM}" -ne 64 ]; then
    echo "[ERROR] Failed to extract valid 64-hex SHA-256 certificate digest from AAB." >&2
    exit 1
  fi
  log "[OK] AAB signature verified. Certificate SHA-256: $(format_colon_sha256 "$AAB_SHA256_NORM")"
fi

# 3. Cross-verify APK and AAB were signed with the exact same certificate
RESOLVED_NORM="${APK_SHA256_NORM:-$AAB_SHA256_NORM}"
if [ -n "$APK_SHA256_NORM" ] && [ -n "$AAB_SHA256_NORM" ]; then
  if [ "$APK_SHA256_NORM" != "$AAB_SHA256_NORM" ]; then
    echo "[ERROR] Signing identity mismatch! APK and AAB were signed with different certificates." >&2
    exit 1
  fi
  log "[OK] APK and AAB signing identities match."
fi

# 4. Verify persistent signing identity against pinned fingerprint if configured
if [ -n "$EXPECTED_SHA256" ]; then
  EXPECTED_NORM="$(normalize_hex "$EXPECTED_SHA256")"
  if [ "${#EXPECTED_NORM}" -ne 64 ]; then
    echo "[ERROR] ANDROID_EXPECTED_CERT_SHA256 is not a valid SHA-256 hex digest." >&2
    exit 1
  fi
  if [ "$RESOLVED_NORM" != "$EXPECTED_NORM" ]; then
    echo "[ERROR] Signing certificate fingerprint mismatch! Production signing key changed unexpectedly." >&2
    echo "  Expected: $(format_colon_sha256 "$EXPECTED_NORM")" >&2
    echo "  Actual:   $(format_colon_sha256 "$RESOLVED_NORM")" >&2
    exit 1
  fi
  log "[OK] Signing certificate matches pinned production identity (ANDROID_EXPECTED_CERT_SHA256)."
fi

FORMATTED_SHA256="$(format_colon_sha256 "$RESOLVED_NORM")"
if [ "$PRINT_SHA256_ONLY" = "true" ]; then
  printf '%s\n' "$FORMATTED_SHA256"
else
  echo "[SUCCESS] Cryptographic release signing verification passed (${FORMATTED_SHA256})."
fi
