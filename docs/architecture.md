# SBM Architecture

## High-Level Overview

SBM uses a **Backend-for-Frontend (BFF)** single-container architecture:

```text
Browser (React 19 + Tailwind + @dnd-kit)
   │  HTTPS / HTTP (Same Origin, HttpOnly Cookies + X-CSRF-Token)
   ▼
Express + TypeScript API Server (Node.js 22, port 3333)
   ├── /api/health        (public version & liveness probe)
   ├── /api/auth/*        (Argon2id auth, session cookies, CSRF issuance)
   ├── /api/workspace     (config + lists with ETag/304 sync)
   ├── /api/boards/*      (multi-board & column layout CRUD)
   ├── /api/lists/*       (list CRUD + atomic cross-list move-item)
   ├── /api/favicon       (SSRF-safe cached favicon proxy)
   ├── /api/metadata      (SSRF-safe HTML <title> fetcher)
   └── /api/import|export (JSON & Netscape HTML transfer)
   │
   ▼
UserStorageService (Per-key async mutex + Atomic temp-file rename)
   └── /data/ (Mounted Docker volume or ./data-local)
```

## Persistence Model

No external database is required. Data is stored as human-readable JSON on disk:

```text
/data/
├── .session-secret             # Auto-generated 64-hex secret (mode 0600) if SESSION_SECRET env is unset
├── users.json                  # User credentials (Argon2id hashes, roles)
├── sessions.json               # Active server-side session token SHA-256 hashes & expiry timestamps
├── cache/favicons/             # Validated binary favicons + detected MIME types
└── users/
    └── <userId>/               # Server-generated UUIDv4
        ├── config.json         # Theme, columnCount, searchEngine, quickLinks[], boards[].columns[][]
        └── lists/
            └── <listId>.json   # One JSON file per bookmark list
```

### Concurrency & Durability

- Mutations are serialized per lock key (`global:users`, `global:sessions`, `user:<userId>`) via an in-memory promise queue in `UserStorageService.withLock`.
- Every write creates a unique `.tmp.<hex>` file in the target directory (mode `0600`) and atomically swaps it into place with `fs.rename()`.
- `GET /api/workspace` computes a SHA-256 `ETag` over the serialized workspace so tabs can revalidate cheaply on `visibilitychange` with `If-None-Match` (`304 Not Modified`).

## Security Architecture

- **Authentication**: `Argon2id` password hashing with unique salts and timing-equalized unknown-user verification. Sessions enforce idle (7-day) and absolute (30-day) timeouts and invalidate all user sessions on logout.
- **Cookies & CSRF**: Session cookies are `HttpOnly` and `SameSite=Lax` (and `Secure` with `__Host-` prefix when `COOKIE_SECURE=true`). State-changing requests (`POST`, `PATCH`, `DELETE`) require a timing-safe double-submit `X-CSRF-Token`.
- **Headers & CSP**: `helmet` enforces a strict Content Security Policy (`default-src 'self'`, no `unsafe-inline` or `unsafe-eval`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Cache-Control: no-store` on API responses.
- **Path Security**: Every user, board, and list ID is validated against a strict UUID regex, and every filesystem path is checked against `resolved.startsWith(dataRoot + path.sep)`.
- **SSRF Protection**: `safeFetchBytes` resolves DNS before connecting, rejects loopback, RFC1918 private networks, CGNAT, and link-local/cloud metadata IPs, re-validates redirects manually, and enforces strict timeout and byte limits. Favicons are verified by image magic bytes (PNG/ICO/GIF/WebP only).
