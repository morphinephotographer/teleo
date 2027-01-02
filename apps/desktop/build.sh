#!/bin/bash
# Builds teleo..app (universal: Apple silicon + Intel) and an installer DMG.
# Needs `npm ci` in the repository first (the page inside the app is built from apps/web).
# Usage: apps/desktop/build.sh                     → apps/desktop/dist/teleo-<version>.dmg
#        TELEO_CHANNEL=test apps/desktop/build.sh  → teleo-test-<version>.dmg, installs beside teleo.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version" 2>/dev/null || echo 1.0.0)"
BUILD="$(date +%Y%m%d%H%M)"
if [ "${TELEO_CHANNEL:-}" = store ]; then
  : "${TELEO_PROFILE:?Mac App Store provisioning profile required}"
  : "${TELEO_SIGN:?Apple Distribution identity required}"
  : "${TELEO_INSTALLER:?Mac Installer Distribution identity required}"
  [ -f "$TELEO_PROFILE" ] || { echo "Distribution profile not found"; exit 1; }
  BUILD="${TELEO_BUILD_NUMBER:-1}"
  [[ "$BUILD" =~ ^[1-9][0-9]{0,3}$ ]] || { echo "Use a build number from 1 to 9999"; exit 1; }
fi
OUT="dist"
if [ "${TELEO_CHANNEL:-}" = preview ]; then
  NAME="Teleo $VERSION"; BUNDLE_ID="cc.teleo.desktop.preview${VERSION//./}"; FILE="Teleo-$VERSION-Preview"
elif [ "${TELEO_CHANNEL:-}" = test ]; then
  NAME="teleo. test"; BUNDLE_ID="cc.teleo.desktop.test"; FILE="teleo-test-$VERSION"
else
  NAME="teleo."; BUNDLE_ID="cc.teleo.desktop"; FILE="teleo-$VERSION"
fi
APP="$OUT/$NAME.app"
ICON_SRC="$ROOT/apps/web/public/mac-icons/teleo_white_matte_fullbleed_v1-1024.png"

rm -rf "$OUT" && mkdir -p "$OUT"

echo "▸ Vosk"
bash scripts/fetch-vosk.sh

echo "▸ Compiling (release, universal)"
if [ -n "${TELEO_BINARY:-}" ]; then
  BIN="$TELEO_BINARY"
else
swift build -c release --arch arm64 --arch x86_64
BIN="$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/TeleoDesktop"
fi

echo "▸ Assembling bundle"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/teleo"
strip -x "$APP/Contents/MacOS/teleo" || true
sed -e "s/__VERSION__/$VERSION/" -e "s/__BUILD__/$BUILD/" -e "s/__NAME__/$NAME/" \
  -e "s/__BUNDLE_ID__/$BUNDLE_ID/" Info.plist > "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"

echo "▸ Page and speech model"
node scripts/build-page.mjs "$APP/Contents/Resources/app.html"
mkdir -p "$APP/Contents/Resources/vosk-ru"
cp Vendor/vosk-ru/{encoder.int8.onnx,decoder.onnx,joiner.int8.onnx,tokens.txt} "$APP/Contents/Resources/vosk-ru/"
cp -R Resources/*.lproj "$APP/Contents/Resources/"
cp Resources/vosk-ru-bpe.vocab "$APP/Contents/Resources/"
cp "$ROOT/THIRD_PARTY_NOTICES.md" "$APP/Contents/Resources/"

echo "▸ App icon"
if [ -n "${TELEO_ICNS:-}" ]; then
  cp "$TELEO_ICNS" "$APP/Contents/Resources/AppIcon.icns"
else
ICONSET="$OUT/AppIcon.iconset"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  sips -z $d $d "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$ICONSET"
fi

if [ "${TELEO_CHANNEL:-}" = store ]; then
  plutil -insert TeleoStoreBuild -bool YES "$APP/Contents/Info.plist"
  cp "$TELEO_PROFILE" "$APP/Contents/embedded.provisionprofile"
  trap 'rm -f "$OUT/profile.plist" "$OUT/store.plist"' EXIT
  security cms -D -i "$TELEO_PROFILE" > "$OUT/profile.plist"
  TEAM=$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$OUT/profile.plist")
  ID=$(/usr/libexec/PlistBuddy -c 'Print :Entitlements:com.apple.application-identifier' "$OUT/profile.plist")
  [[ "$ID" == *".$BUNDLE_ID" ]] || { echo "Use an explicit provisioning profile for $BUNDLE_ID"; exit 1; }
  cp Teleo.entitlements "$OUT/store.plist"
  /usr/libexec/PlistBuddy -c "Add :com.apple.application-identifier string $ID" "$OUT/store.plist"
  /usr/libexec/PlistBuddy -c "Add :com.apple.developer.team-identifier string $TEAM" "$OUT/store.plist"
  if /usr/libexec/PlistBuddy -c 'Print :ProvisionedDevices' "$OUT/profile.plist" >/dev/null 2>&1; then
    echo "Use a Mac App Store distribution profile, not a development profile"; exit 1
  fi
  if /usr/libexec/PlistBuddy -c 'Print :ProvisionsAllDevices' "$OUT/profile.plist" 2>/dev/null | grep -qx true; then
    echo "A Developer ID profile cannot be used for the Mac App Store"; exit 1
  fi
  codesign --force --sign "$TELEO_SIGN" --entitlements "$OUT/store.plist" "$APP"
elif [ "${TELEO_CHANNEL:-}" = preview ]; then
  codesign --force --sign - --entitlements Teleo.entitlements --timestamp=none "$APP"
else
  codesign --force --sign - --timestamp=none "$APP"
fi
codesign --verify --strict --verbose=2 "$APP"
plutil -lint "$APP/Contents/Info.plist"
lipo -info "$APP/Contents/MacOS/teleo"

if [ "${TELEO_CHANNEL:-}" = store ]; then
  productbuild --component "$APP" /Applications --sign "$TELEO_INSTALLER" "$OUT/$FILE.pkg"
  pkgutil --check-signature "$OUT/$FILE.pkg"
  exit 0
fi
if [ "${TELEO_CHANNEL:-}" = preview ]; then
  (cd "$OUT" && ditto -c -k --keepParent "$NAME.app" "$FILE.zip")
  exit 0
fi
echo "▸ DMG"
STAGE="$OUT/dmg"
mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
DMG="$OUT/$FILE.dmg"
hdiutil create -volname "$NAME" -srcfolder "$STAGE" -ov -format UDZO -imagekey zlib-level=9 "$DMG" >/dev/null
rm -rf "$STAGE"
( cd "$OUT" && ditto -c -k --keepParent "$NAME.app" "$FILE-app.zip" )
ls -lh "$OUT"
echo "✓ $DMG"
