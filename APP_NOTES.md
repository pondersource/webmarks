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

## How bookmarks are saved

`app/services/storage.js` keeps one list from two places:

- **The archive:** JSON documents in `/bookmarks/archive/`, with an id made
  from the web address. This is what remoteStorage, Dropbox, Google Drive and
  OneDrive use, and what older versions of Webmarks wrote everywhere.
- **Native bookmarks:** the format that other apps on Solid, Linked Web
  Storage, NextGraph and Atomic use, through `@pondersource/bookmarks-native`
  (`isNative` on the model). New bookmarks go here when such a storage is
  connected.

Bookmarks stay where they are until the person presses Move. A document is only
removed after its native bookmark was read back complete. One with a thumbnail
or with an address that is not http(s) has no complete native form and stays in
the archive. The date it was made moves along, also on Atomic. The date of the
last edit does not. The rules are in `app/utils/native-bookmarks.js`.

## Signing in to Linked Web Storage

People sign in at our own server, https://lws.pondersource.com
(`lwsOpenID` in `config/environment.js`). That server reads
`public/lws-client.json` from the live site to know where it may send people
back to, so another address of the app cannot sign in. To try it locally, set
`LWS_ISSUER` and `LWS_CLIENT_ID` while building, and serve a copy of that file
with your local addresses.
