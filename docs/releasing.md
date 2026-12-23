# Android releases

The public ARM64 build uses application ID `cz.reactionlights.trainer`. Its signing certificate SHA-256 fingerprint is:

```text
D3:54:C5:10:8B:E9:D9:81:6B:4A:F5:AF:0E:1B:5F:E3:04:FE:80:21:6E:CD:2A:3A:7A:6A:D2:C5:2C:8D:1F:32
```

## Verify a download

Download the APK and its matching `.sha256` file from the same GitHub release. Compare the output of the following command with the checksum file. For a certificate check, use Android SDK Build Tools.

```powershell
Get-FileHash .\ReactionLights-0.1.0-arm64-v8a.apk -Algorithm SHA256
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --print-certs .\ReactionLights-0.1.0-arm64-v8a.apk
```

## Maintainer build

Use a clean checkout, Node 22, JDK 17, Android SDK 36, Build Tools 36.0.0 and the NDK requested by Gradle. Set `ANDROID_HOME` and `JAVA_HOME`. Bump the app version and Android version code for the next release before generating native files. Keep package metadata and the lockfile in sync.

```powershell
npm ci
npm run typecheck
npm test
npx expo prebuild --platform android --no-install
Push-Location android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=2
Pop-Location
.\scripts\sign-android.ps1
```

The signing script expects the maintainer's PKCS#12 key under the alias `reactionlights` and a password file in a private directory outside the checkout. Use `-SigningDirectory` to change the location. Keep both files out of Git and back them up securely. Forks must use their own key and update their documented fingerprint. Never distribute the default Gradle development signature as an official release.

The script checks the package, version and ABI, signs the APK, verifies its signature and creates the checksum in `dist/`. Inspect the printed certificate fingerprint before publishing. Test the final package on hardware. Check launching, BLE permissions, reconnect behavior, timing, profile persistence and updates.

## Publish on GitHub

Push the reviewed commit and annotated tag. Create a GitHub release for that tag, paste the corresponding changelog section and attach the APK and SHA-256 file from `dist/`. Keep the unsigned iOS workflow artifact separate.

For the first release, an authenticated maintainer can use GitHub CLI after pushing the tag:

```powershell
gh release create v0.1.0 --verify-tag --title "Reaction Lights 0.1.0" --notes-file docs/release-0.1.0.md dist/ReactionLights-0.1.0-arm64-v8a.apk dist/ReactionLights-0.1.0-arm64-v8a.apk.sha256
```
