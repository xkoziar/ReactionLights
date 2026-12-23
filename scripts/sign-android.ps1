# Run from the repository root after Gradle assembles an ARM64 release build.
[CmdletBinding()]
param(
    [string]$SigningDirectory = (Join-Path $HOME '.android/reaction-lights-release'),
    [string]$Sdk = $env:ANDROID_HOME
)
$ErrorActionPreference = 'Stop'
if (-not $Sdk) { throw 'Set ANDROID_HOME first.' }
$tools = Join-Path $Sdk 'build-tools/36.0.0'
$signer = Join-Path $tools 'apksigner.bat'
$key = Join-Path $SigningDirectory 'release.p12'
$password = Join-Path $SigningDirectory 'password.txt'
$inputApk = 'android/app/build/outputs/apk/release/app-release.apk'
$version = (Get-Content -Raw app.json | ConvertFrom-Json).expo.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a semantic version.' }
$name = "ReactionLights-$version-arm64-v8a.apk"
$apk = Join-Path 'dist' $name
New-Item -ItemType Directory -Force dist | Out-Null
if (Test-Path $apk) { throw "Release already exists at $apk. Check the version first." }
$info = & (Join-Path $tools 'aapt2.exe') dump badging $inputApk
if ($LASTEXITCODE -or -not ($info -match "^package: name='cz\.reactionlights\.trainer'.*versionName='$([regex]::Escape($version))'") -or
    -not ($info -match "^native-code: 'arm64-v8a'\s*$")) { throw 'Unexpected app ID, version or architecture.' }
& $signer sign --ks $key --ks-key-alias reactionlights --ks-pass "file:$password" --v4-signing-enabled false --out $apk $inputApk
if ($LASTEXITCODE) { throw 'Signing failed.' }
& $signer verify --verbose --print-certs $apk
if ($LASTEXITCODE) { throw 'Signature verification failed.' }
$hash = (Get-FileHash -Algorithm SHA256 $apk).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$PWD/$apk.sha256", "$hash  $name`n", [Text.Encoding]::ASCII)
Write-Output "$hash  $name"
