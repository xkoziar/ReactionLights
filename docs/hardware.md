# Light compatibility

The trainer discovers up to six Bluetooth LE peripherals. The advertised local name or device name must start with `$REACT-` and a number from 1 to 99. A hyphenated suffix is accepted. Lights must also support the commands below.

| Nordic UART role | UUID |
| --- | --- |
| Service | `6e400001-b5a3-f393-e0a9-e50e24dcca9e` |
| RX (commands) | `6e400002-b5a3-f393-e0a9-e50e24dcca9e` |
| TX (notifications) | `6e400003-b5a3-f393-e0a9-e50e24dcca9e` |

The [protocol implementation](../src/protocol.ts) supports red, green and blue, light and firm taps, two proximity settings and an optional beep. The tested firmware emits four-byte hit messages starting with `30 00` in hexadecimal. Battery notifications are ignored. The last two hit bytes did not reliably represent reaction time during testing.

A Color battle point belongs to the color of the light that was hit. The hardware does not identify who hit it. A match needs at least one light per player.

## Troubleshooting

- If no lights appear, close competing Bluetooth apps and turn the lights on again. Check Bluetooth and Nearby Devices permissions. Older Android versions may also request location for scanning.
- Starting a manual search, losing a required light or moving the app into the background pauses training. Restore the connections and tap **Resume**. If a light is still blinking green, search again.
- Android can retain a pending Bluetooth connection after the app closes. The Android helper waits for the previous link to close before reconnecting. If it stays stuck, toggle Bluetooth on the phone.
- When reporting a problem, include the OS, model, number of lights, sensor and game. Remove device addresses, names of players and personal information.
