# Experimental all-backend storage preview

Preview 11 adds the OneDrive, Linked Web Storage, AtomicServer and NextGraph
provider icons. The NextGraph wallet server defaults to
https://nextgraph.net. The same selected origin receives wallet consent and SDK
requests. The choice survives the iframe handoff and the guest-export flow.

- core: `remotestoragejs-2.0.0-beta.10-pondersource.14.tgz`; SHA-256
  `2128874e7ac2d2bcf00e968e89ac0b3adff24082c207ee7bc91be327ef7f03ae`; source
  `f211bb8600fd03e40f609d4ac15e172aefe4db2b`.
- widget: `remotestorage-widget-1.8.2-pondersource.6-preview.11.tgz`; SHA-256
  `89b848d3ce4c8b023dd367fbfd6497a2e0b21b9416242dfb2cff2482610342ac`; source
  `bce15da652105ddfcface5463b31468559b7c356`.

Archives include source and artifact provenance. Existing document formats,
licenses, scope modules and durable recovery are retained. Real wallet/broker,
two-device/offline and signed-in OneDrive acceptance remain separate.
These are experimental fork builds and are not published to npm.

The wallet form remains visible after the mobile provider list collapses.
