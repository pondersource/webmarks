# Notes on Webmarks

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [raucao/webmarks](https://github.com/raucao/webmarks)
- **Live site:** <https://webmarks.pondersource.com>, published on every push
  to `master` (`.github/workflows/pages.yml`)

## Checks

Use Node.js 22 and `npm ci`.

- `npm test`
- `npm run build -- --environment=production`
- `npm --prefix acceptance test` for the browser tests;
  [README.md](README.md) says how to install them. `stub.spec.cjs` replaces
  rs.js with [acceptance/rs-stub](acceptance/rs-stub/README.md),
  `bookmarks.spec.cjs` uses the real one with a local storage server, and
  `atomic.spec.cjs` tests the Atomic version.
