<img src="assets/icon.png" width="82" alt="Reaction Lights logo">

# Reaction Lights

Train with up to six Bluetooth lights, race a friend for the first hit, and track your reaction time across sessions. Player profiles and results stay in the app. No account is required.

[Android releases](https://github.com/xkoziar/ReactionLights/releases) · [iPhone build guide](docs/ios.md) · [Privacy](PRIVACY.md) · [MIT license](LICENSE)

## Before you install

You need physical Bluetooth Low Energy lights that advertise as `$REACT-<number>` and implement the [supported Nordic UART protocol](docs/hardware.md). The name alone does not guarantee compatibility. An emulator can preview the interface. A training session needs real lights.

- **Android** — Download the ARM64 APK from Releases. The manifest requires Android 7.0 (API 24) or later. Development testing used a Samsung Galaxy S20 running Android 13 and an Android emulator.
- **iPhone** — The [iOS workflow](.github/workflows/ios.yml) builds an unsigned device IPA on a GitHub-hosted Mac. You must sign it before installing. Physical iPhone and multi-light operation still need validation.
- **Existing development installs** — A development build can have a different signing certificate. Android will reject an in-place update with a different signature. Uninstalling erases local profiles and results. Keep your existing installation if you need that data.

## Start a session

1. Close any other app connected to the lights. Turn each light on with a short button press.
2. Tap **Find lights** and allow Bluetooth access. Wait for the lights you want to use.
3. Choose a game from the menu. Under **Activation**, choose the sensor, sound and, where available, target color.
4. Choose **Players** to assign profiles or leave **Quick play** selected for an anonymous session. In Color battle, assign one player per color.
5. Turn on **Show results at the end** if you want the summary to open automatically. Tap **Start training**.

English is the default. Choose **App language** at the bottom of the menu to switch to Czech. The app remembers your choice.

## Games

| Game | Lights | How to play |
| --- | ---: | --- |
| Free training | 1+ | Hit random targets. Set a duration, a fixed or random delay and a time limit per target. |
| Sequence | 1+ | Follow light numbers in ascending order, then repeat. |
| Shuffle | 1+ | Hit each light once per round in random order. |
| Spot the difference | 3+ | Hit the one light with a different color. |
| Color battle | 2–3 minimum | Each player follows a color. The first hit scores and the colors move. Play for 30, 60 or 90 seconds. |
| Ten targets | 1+ | Make ten attempts with two seconds per target. |
| Speed up | 1+ | Each hit cuts the limit by 0.2 s, from 3 s to 0.6 s. Three misses end the game. |

The phone measures the interval from issuing a light command to receiving a hit notification. Bluetooth and phone latency are part of the measurement. Compare sessions on similar hardware and settings.

## Player history

Open a player from the menu to see totals, per-game statistics and dated sessions. Each chart point represents the average successful hit time in one session. Lower is faster. Tap a point to inspect that session. Sessions without hits have no chart point.

Quick play does not create a profile. Renaming a player keeps their history. Deleting a profile requires confirmation and removes that player's history.

## Development

Use Node.js 22.13 or a newer 22.x release, npm and the native tools for the target platform. The project uses Expo SDK 56, React Native and TypeScript. Expo Go lacks the native BLE module.

```sh
npm ci
npm run typecheck
npm test
npm run android -- --device
```

For iOS development on macOS, install Xcode and CocoaPods, then use `npm run ios -- --device`. Choose your own signing team. After the development build is installed, use `npm start` for JavaScript changes.

Expo generates the root native projects. The Android-only connection helper under [modules](modules/reaction-lights-acl) is source code and must stay in Git.

[Build and release](docs/releasing.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

Reaction Lights is an independent project. The MIT license covers the project code. Dependencies retain their respective licenses.
