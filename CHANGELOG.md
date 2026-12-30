# Changelog

## [1.4.1](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.4.0...simple-bookmark-manager-v1.4.1) (2026-12-30)


### Bug Fixes

* **perf:** drop Zod from client bundle, extend image cache TTL, and add 1100w WebP ([7d6d681](https://github.com/seehase/simple-bookmark-manager/commit/7d6d6817f45942c687719c43ac27e46b7b963029))
* **seo:** serve dynamic /llms.txt and optimize client bundle, image sizing, and cache TTL ([d9acc64](https://github.com/seehase/simple-bookmark-manager/commit/d9acc64519cfc12e52e38a0804d88e05176d2085))
* **seo:** serve dynamic /llms.txt instead of SPA HTML fallback ([b195038](https://github.com/seehase/simple-bookmark-manager/commit/b1950384d1c15df6b0de0ecb91b8818c29be5954))

## [1.4.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.3.3...simple-bookmark-manager-v1.4.0) (2026-12-30)


### Features

* **seo:** add host-agnostic SEO endpoints, metadata, contrast, and bundle optimizations ([04c7d25](https://github.com/seehase/simple-bookmark-manager/commit/04c7d2532dffa00e72810bec8f70eb96f20594e1))
* **seo:** add host-agnostic SEO endpoints, metadata, contrast, and bundle optimizations ([8506c2d](https://github.com/seehase/simple-bookmark-manager/commit/8506c2d6bcb694dbf7a33bb0bccb805ed82e42a1))

## [1.3.3](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.3.2...simple-bookmark-manager-v1.3.3) (2026-12-28)


### Bug Fixes

* **lint:** consolidate Markdown linting into Biome and resolve all lint warnings ([6ec452a](https://github.com/seehase/simple-bookmark-manager/commit/6ec452a948b1f370ba2f6044e0dc0beec1e8f9fa))
* removed markdownlint-cli2 and replaced with biome ([2776714](https://github.com/seehase/simple-bookmark-manager/commit/27767142292ec9b655e456042c84fded7877d443))

## [1.3.2](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.3.1...simple-bookmark-manager-v1.3.2) (2026-12-28)


### Bug Fixes

* dependency updates ([f5bcca4](https://github.com/seehase/simple-bookmark-manager/commit/f5bcca48dc3627f2d1d6eefdc0cbeca4551de378))
* **deps:** upgrade to TypeScript 7, Express 5, Biome, and latest dependencies ([f231a16](https://github.com/seehase/simple-bookmark-manager/commit/f231a1624359ad3431498bcb2edfe756c557b05d))
* Upgrade to TS7 ([d4c2324](https://github.com/seehase/simple-bookmark-manager/commit/d4c2324d50f0c5e993df850721547232d5ccc816))

## [1.3.1](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.3.0...simple-bookmark-manager-v1.3.1) (2026-12-27)

### Bug Fixes

- highlight Offline Start Page on Landing Page and allow logged-in Start Page toggle ([c3f744c](https://github.com/seehase/simple-bookmark-manager/commit/c3f744c3ac0cb5ee854905f15d19fb4428d4bd21))
- highlight Offline Start Page on Landing Page and allow logged-in Start Page toggle ([5ee0096](https://github.com/seehase/simple-bookmark-manager/commit/5ee0096d09a4946176f6fc5e7963c0eb5602fc48))

## [1.3.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.2.0...simple-bookmark-manager-v1.3.0) (2026-12-27)

### Features

- add Offline Start Page HTML export and extensible 5-language i18n (en, de, fr, es, nl) ([945d30c](https://github.com/seehase/simple-bookmark-manager/commit/945d30c0e7c4d5c201516f41628486fb0895be9f))
- add Offline Start Page HTML export and extensible 5-language i18n (en, de, fr, es, nl) ([ca41803](https://github.com/seehase/simple-bookmark-manager/commit/ca418036c55aa974102dedcb4442662cf0cbd302))

## [1.2.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.1.0...simple-bookmark-manager-v1.2.0) (2026-12-26)

### Features

- support optional /data/legal Markdown pages (Impressum and Priv… ([3988368](https://github.com/seehase/simple-bookmark-manager/commit/3988368ad8cd24af49f3856841200668a0dc470e))
- support optional /data/legal Markdown pages (Impressum and Privacy) ([6585452](https://github.com/seehase/simple-bookmark-manager/commit/6585452014bd211a6f3a69c4a633a10d0bf11635))

## [1.1.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.0.1...simple-bookmark-manager-v1.1.0) (2026-12-26)

### Features

- add new bookmarks at top by default with top/bottom preference ([679e2c0](https://github.com/seehase/simple-bookmark-manager/commit/679e2c06991276cc9763418e02703fd3e053e10b))
- add new bookmarks at top by default with top/bottom preference ([0fcf408](https://github.com/seehase/simple-bookmark-manager/commit/0fcf408953097754a7716531407c5c85b8705eb9))

## [1.0.1](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v1.0.0...simple-bookmark-manager-v1.0.1) (2026-12-26)

### Bug Fixes

- **deps:** release 1.0.1 with updated dependencies and Node 26 runtime ([126b72c](https://github.com/seehase/simple-bookmark-manager/commit/126b72c0d535ed4bc3e0ddf2037f1c2cfe262e92))
- **deps:** release 1.0.1 with updated dependencies and Node 26 runtime ([ba9827e](https://github.com/seehase/simple-bookmark-manager/commit/ba9827e44af2d7250369f3614d3ce6cb7ae9f2db))

## [1.0.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v0.3.0...simple-bookmark-manager-v1.0.0) (2026-12-26)

### Features

- add admin user management (list, block, delete, last activity, and dormant user pruning) ([efb9aa7](https://github.com/seehase/simple-bookmark-manager/commit/efb9aa748bb673a0c37aea2d46a940531e424627))
- add cross-board search, notes/tags, DnD to Quick Links & boards, Find Broken Links, simplified menu, Dependabot, and dep upgrades ([683b2c3](https://github.com/seehase/simple-bookmark-manager/commit/683b2c309d3472adfef98c19fe6c63befa16f169))
- add in-app Markdown Help/Docs viewer, inviting Landing Page, and client-only Demo Sandbox ([39c0aa1](https://github.com/seehase/simple-bookmark-manager/commit/39c0aa1eb0b3771d4f56efb289bc38b72acf7c0d))
- **security:** add public-instance hardening, PoW registration, quotas, jimp icon re-encoding, and Docker isolation ([4db2cdb](https://github.com/seehase/simple-bookmark-manager/commit/4db2cdb4cfc141c4223af3656a5b610ac458b6f4))
- **ui:** collapse list and board actions into hover-only dropdown menus ([a100851](https://github.com/seehase/simple-bookmark-manager/commit/a100851eeaba28a49bab28dafc36b515a9530bec))

### Bug Fixes

- **review:** fix overwrite storage quota delta, enforce Trash restore quotas, and normalize relative doc links ([e409f45](https://github.com/seehase/simple-bookmark-manager/commit/e409f45890aa9ef0a376f4118881e3d9cf2e8e8e))

### Miscellaneous Chores

- prepare release 1.0.0 ([17356a2](https://github.com/seehase/simple-bookmark-manager/commit/17356a2ef28cbdfa7feb91120aa9f48acf2072eb))

## [0.3.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v0.2.0...simple-bookmark-manager-v0.3.0) (2026-12-25)

### Features

- add delete confirmation modal and per-user Trash with restore ([5c93bae](https://github.com/seehase/simple-bookmark-manager/commit/5c93bae6492f62d4a029ebf1ec8a0f172b162ce5))
- add move and copy list between boards with Undo support ([a374bf0](https://github.com/seehase/simple-bookmark-manager/commit/a374bf089e3556049e22eee5a7c02d849bc920b3))
- add short description and GitHub repository link to start page ([b293b49](https://github.com/seehase/simple-bookmark-manager/commit/b293b491ad7aa01f0d681f1c5de5af765ad282eb))
- add Trash icon in top bar, bookmark Trash archiving, and drag-and-drop TrashDrawer restore ([9c4c40d](https://github.com/seehase/simple-bookmark-manager/commit/9c4c40d6136b5cbcae38a5f6f869e7bc62f5452d))
- allow reordering board tabs via drag and drop ([4623444](https://github.com/seehase/simple-bookmark-manager/commit/462344435de5dee54855df66628e89be26e1ebbe))
- move to trash ([c220069](https://github.com/seehase/simple-bookmark-manager/commit/c220069b66e963db47b14b38cb66da505b3e82ad))

## [0.2.0](https://github.com/seehase/simple-bookmark-manager/compare/simple-bookmark-manager-v0.1.0...simple-bookmark-manager-v0.2.0) (2026-12-25)

### Features

- add About/Disclaimer modal with GitHub link, clickable SBM logo, user menu entry, and subtle footer ([7863881](https://github.com/seehase/simple-bookmark-manager/commit/78638816b1c74a94071ed1a161deffc10ff4e238))
- add global host-keyed favicon cache with LRU, disk persistence, dedup, and HTML icon discovery ([0dc380c](https://github.com/seehase/simple-bookmark-manager/commit/0dc380c0cf79109dd5ebf944f0fcb20f3652d47d))
- add invite-only registration mode (default), bootstrap invite, and invite management ([0b0cdb7](https://github.com/seehase/simple-bookmark-manager/commit/0b0cdb7c93a4320c904d12a7ced4f22569c3a2c4))
- add multi-board/Chrome HTML import, Appearance & Preferences settings, User Menu, and ignore .vscode ([cfd50ea](https://github.com/seehase/simple-bookmark-manager/commit/cfd50ea3c08d8b288d02065f96e22fcdab928de8))
- add per-user alternative icon URL and private icon upload bypassing global cache ([1f71bc9](https://github.com/seehase/simple-bookmark-manager/commit/1f71bc980b5b5f5f2fe8bb3bd99109e4d61d5bd1))
- serve cached monogram SVG for missing favicons, skip LAN icon fetches, and add Refresh Icon Cache ([aa33684](https://github.com/seehase/simple-bookmark-manager/commit/aa33684554c6f2cc4123e01680d97bd1bceab5df))

### Bug Fixes

- avoid splitting UTF-16 surrogate pairs in ItemIcon labelChar causing URIError ([066d7ba](https://github.com/seehase/simple-bookmark-manager/commit/066d7baec8d9e90593beb788b0b205f7c860cce6))
- cache intranet/unresolvable favicon misses as 200 monogram SVGs instead of 400 errors ([08647c6](https://github.com/seehase/simple-bookmark-manager/commit/08647c6573066a328a7396ce5596d2f7ce3986be))
- improve list drag-and-drop with type-aware collision detection, DragOverlay, and full-height empty columns ([13fb397](https://github.com/seehase/simple-bookmark-manager/commit/13fb397dc0df720067f492474bea34d77df13737))
- phase 1 review findings (80%+ coverage and vitest config) ([8d9f7a4](https://github.com/seehase/simple-bookmark-manager/commit/8d9f7a4f813665bba27bdfaf7ed4cd1ea0688bb2))
- phase 2 review findings (zero lint warnings and timing-safe login) ([4ce3213](https://github.com/seehase/simple-bookmark-manager/commit/4ce3213d0e16df451337ebd7fb502ec748c04350))
- phase 3 review findings (80%+ coverage across all metrics) ([9d88c3b](https://github.com/seehase/simple-bookmark-manager/commit/9d88c3b78ca2c8c6a1b4c2159c94dc14b45afb02))
- phase 4 review findings (pointer stopPropagation and DnD edge-case coverage) ([f9a54c8](https://github.com/seehase/simple-bookmark-manager/commit/f9a54c8f145c02eb74835d5a704642d478526e9e))
- phase 5 review findings (keyboard UX, bookmarklet, and Fetch Title coverage) ([c527aed](https://github.com/seehase/simple-bookmark-manager/commit/c527aed1e4c11331a42a7130c5380e8c483fa2bd))
- phase 6 review findings (workspace wildcard for release-please SemVer) ([a8e9000](https://github.com/seehase/simple-bookmark-manager/commit/a8e9000d6efbcc838e80b1d403209ed6102d04bc))
- prevent stale index.html caching on /assets fallback and add React error boundary ([cc170b7](https://github.com/seehase/simple-bookmark-manager/commit/cc170b700e20d36054ab0817ce0b28f25b2d9f30))
- **security:** unify invite file locking, cap per-user icon uploads, and restrict global cache refresh to admins ([f7f88d7](https://github.com/seehase/simple-bookmark-manager/commit/f7f88d7a9f8b121b1f3892eca9390da5a7cbefb8))
- support PUID/PGID in docker-compose.yml for macOS Podman and NAS mounts ([c42c4b6](https://github.com/seehase/simple-bookmark-manager/commit/c42c4b617a51db0a98bb967dffc79e613bea2e58))
