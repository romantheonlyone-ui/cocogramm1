#!/usr/bin/env bash
# Сборка unsigned IPA для Cocogramm.
#
# На macOS достаточно Xcode Command Line Tools — скрипт сам найдёт SDK через xcrun.
# На Linux нужен iOS SDK (например, theos/sdks) и clang с ld64.lld:
#   IOS_SDK=/path/to/iPhoneOS16.5.sdk CLANG=clang ./build.sh
#
# Результат: build/Cocogramm-unsigned.ipa
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${IOS_SDK:-}"
CLANG="${CLANG:-clang}"
LDFLAGS=()

if [ -z "$SDK" ] && command -v xcrun >/dev/null 2>&1; then
  SDK="$(xcrun --sdk iphoneos --show-sdk-path)"
  if [ "$CLANG" = "clang" ]; then
    CLANG="$(xcrun --find clang)"
  fi
fi

if [ -z "$SDK" ] || [ ! -d "$SDK" ]; then
  echo "iOS SDK не найден: ${SDK:-<пусто>}" >&2
  echo "На macOS установите Xcode Command Line Tools." >&2
  echo "На Linux задайте IOS_SDK=/path/to/iPhoneOS.sdk" >&2
  exit 1
fi

if [ "$(uname -s)" != "Darwin" ]; then
  LDFLAGS=(-fuse-ld=lld)
fi

APP="$ROOT/build/Payload/Cocogramm.app"
OUT="$ROOT/build/Cocogramm-unsigned.ipa"

rm -rf "$ROOT/build"
mkdir -p "$APP"

CFLAGS=(
  -target arm64-apple-ios16.0
  -isysroot "$SDK"
  -fobjc-arc
  -O2
  -Wall
  -Wextra
  -Wno-unused-parameter
)

FRAMEWORKS=(
  -framework UIKit
  -framework WebKit
  -framework Foundation
  -framework CoreGraphics
  -framework QuartzCore
)

echo "→ Cocogramm.app"
if [ "${#LDFLAGS[@]}" -gt 0 ]; then
  "$CLANG" "${CFLAGS[@]}" "${LDFLAGS[@]}" "${FRAMEWORKS[@]}" -o "$APP/Cocogramm" "$ROOT/main.m"
else
  "$CLANG" "${CFLAGS[@]}" "${FRAMEWORKS[@]}" -o "$APP/Cocogramm" "$ROOT/main.m"
fi

cp "$ROOT/Info.plist" "$APP/Info.plist"
cp "$ROOT/icons/"*.png "$APP/"

echo "→ Cocogramm-unsigned.ipa"
(
  cd "$ROOT/build"
  COPYFILE_DISABLE=1 zip -qry "$OUT" Payload
)

echo "✓ Готово: $OUT"
