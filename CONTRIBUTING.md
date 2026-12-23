# Contributing

Reaction Lights is maintained by [@xkoziar](https://github.com/xkoziar). The maintainer authors and merges changes. Please use Issues for bug reports and feature requests. Unsolicited pull requests may be closed. Forks are welcome under the [MIT license](LICENSE).

Use English for documentation, issues and commit messages. Keep user-facing changes available in English and Czech. Use [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(ble): resume after reconnecting a light`.

## Maintainer checklist

- Run `npm ci`, `npm run typecheck` and `npm test` with Node.js 22.13 or newer in the 22.x line.
- Exercise the affected screens in both languages and test existing saved profiles when changing storage.
- Check scanning, hits, timeouts, pause and reconnect on real hardware for Bluetooth changes. Simulated tests alone do not validate the radio.
- Keep signing keys, personal device identifiers, local logs and generated binaries out of source control.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).
