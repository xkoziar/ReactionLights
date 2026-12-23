# Build an iPhone IPA from Windows

The [iOS IPA workflow](../.github/workflows/ios.yml) runs on a GitHub-hosted Mac. It produces an **unsigned** ARM64 device build. No Apple ID, certificate or signing password is needed in GitHub Actions. You still need to sign the IPA for your own iPhone.

## Get the file

1. Push the repository to the `main` branch on GitHub. Make sure Actions is enabled.
2. Open **Actions → iOS IPA**. The first push and subsequent app changes start a build automatically. To rebuild manually, select **Run workflow**, choose the branch and confirm.
3. Open a successful run. Under **Artifacts**, download **ReactionLights-unsigned.ipa** while signed into GitHub. Artifacts expire after 14 days.

The workflow installs dependencies from the lockfile, generates the iOS workspace with Expo, installs pods, compiles Release for a physical device and checks the bundle ID, Bluetooth permission, CPU architecture and embedded JavaScript. It packages the app under `Payload/` and tests the ZIP structure.

If a build fails, check the first failed step. Confirm the selected Xcode version is present on [GitHub's macOS runner image](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md). The first successful workflow run and a device test are required to validate the native build.

## Install on your iPhone

One Windows option is [Sideloadly](https://sideloadly.io/), a third-party signer. Review its requirements and account handling before using it. Connect your iPhone, select your device and the downloaded IPA, sign in with your own Apple Account in the signer and start installation. Follow the device prompts for trust and Developer Mode if required.

Free personal signing generally requires refreshing the app within seven days. See [Apple's account limits](https://developer.apple.com/help/account/basics/about-your-developer-account). Keep the same signing identity and bundle identifier across updates to help preserve local data. Never put Apple credentials in this repository, in issues or in build logs.

This workflow does not submit builds to TestFlight or the App Store. Expo Go cannot load this project's native Bluetooth module.
