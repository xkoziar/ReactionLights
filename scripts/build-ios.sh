#!/usr/bin/env bash
# Run from the repository root on macOS with Xcode and CocoaPods installed.
set -euo pipefail
xcodebuild -version
npx --no-install expo prebuild --platform ios --no-install
(cd ios && pod install)

workspaces=(ios/*.xcworkspace)
[[ ${#workspaces[@]} == 1 && -d "${workspaces[0]}" ]] || { echo "Expected one Expo workspace"; exit 1; }
scheme=$(basename "${workspaces[0]}" .xcworkspace)
temp=$(mktemp -d)
export NODE_BINARY
NODE_BINARY=$(command -v node)
export NODE_ENV=production
xcodebuild -workspace "${workspaces[0]}" -scheme "$scheme" \
  -configuration Release -destination 'generic/platform=iOS' \
  -derivedDataPath "$temp/DerivedData" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=NO -quiet build

apps=("$temp"/DerivedData/Build/Products/Release-iphoneos/*.app)
[[ ${#apps[@]} == 1 && -d "${apps[0]}" ]] || { echo "Expected one device app"; exit 1; }
app=${apps[0]}
info="$app/Info.plist"
[[ $(plutil -extract CFBundleIdentifier raw "$info") == cz.reactionlights.trainer ]]
[[ -n $(plutil -extract NSBluetoothAlwaysUsageDescription raw "$info") ]]
executable=$(plutil -extract CFBundleExecutable raw "$info")
lipo "$app/$executable" -verify_arch arm64
test -s "$app/main.jsbundle"
mkdir -p dist "$temp/Payload"
ditto "$app" "$temp/Payload/$(basename "$app")"
ipa="$PWD/dist/ReactionLights-unsigned.ipa"
ditto -c -k --norsrc --keepParent "$temp/Payload" "$ipa"
unzip -tq "$ipa"
shasum -a 256 "$ipa"
