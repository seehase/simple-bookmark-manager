# AGENT.md — SBM (SimpleBookmarkManager) Handbook

> **IMPORTANT — Mandatory Workflow Rules**
>
> - **Do NOT start implementation without explicit user approval.** Always present a plan or confirm before making code changes when asked or when scope is non-trivial.
> - **Store all plans under `/docs/plans/`.** Implementation plans must be saved in `/docs/plans/<plan-name>.md` and must **not** be exposed in the in-app Help & Docs UI.
> - **Do NOT commit or push files to Git** unless the user explicitly instructs you to commit/push. Only modify files and leave committing to the user unless told otherwise.

This document gives developers and AI coding agents everything needed to understand SBM's architecture and safely add new features.

## 1. Repository Layout

```text
simple-bookmark-manager/
├── shared/src/index.ts            # Shared TypeScript types, Zod schemas, URL/UUID validators
├── server/src/
│   ├── index.ts                   # Server entrypoint (binds HOST:PORT, default 127.0.0.1:3333)
│   ├── app.ts                     # Express app factory (Helmet CSP, CORS, rate limits, CSRF, routes)
│   ├── config.ts                  # .env.local loader & AppConfig resolver
│   ├── logger.ts                  # Structured logger with automatic secret redaction
│   ├── storage/userStorage.ts     # Atomic JSON persistence, UUID path guards, per-user mutex, ETag
│   ├── auth/                      # Argon2id AuthService, session cookies, CSRF middleware
│   ├── security/safeFetch.ts      # SSRF-protected outbound HTTP fetcher & image magic-byte check
│   └── routes/                    # authRoutes.ts, workspaceRoutes.ts, toolsRoutes.ts
├── client/src/
│   ├── App.tsx                    # Auth bootstrap & dark/light theme sync
│   ├── api/client.ts              # Fetch wrapper with in-memory CSRF token (zero localStorage auth)
│   ├── utils/dndHelpers.ts        # Pure @dnd-kit list, item, and quick-link move helpers
│   ├── utils/passwordStrength.ts  # Password strength indicator helper
│   └── components/                # AuthView, WorkspaceView, TopBar, BookmarkListCard, Modals, ItemIcon, UndoToast
├── scripts/bump-version.mjs       # Synchronized SemVer bumper across all workspace package.json files
├── docs/                          # user-guide.md, architecture.md, implementation.md, plans/
└── .github/
    ├── skills/                    # implement-feature, write-tests, lint-and-format, code-review
    └── workflows/                 # ci.yml, release.yml
```

## 2. Core Invariants & Security Rules

1. **Per-User JSON Storage (`UserStorageService`)**:
   - Every user lives under `<DATA_DIR>/users/<userId>/` (`config.json` + `lists/<listId>.json`).
   - All `userId`, `boardId`, and `listId` values MUST be validated UUIDs (`UUID_REGEX`) and resolved via `resolveInsideRoot()`.
   - All writes MUST be wrapped in `withLock(...)` and written atomically via `writeJsonAtomic()` (temp file + `rename`).
2. **Authentication, Sessions & CSRF**:
   - Passwords are hashed with `argon2.argon2id`. Sessions are stored as SHA-256 hashes in `<DATA_DIR>/sessions.json` with idle (7d) and absolute (30d) expiration.
   - Cookies are `HttpOnly`, `SameSite=Lax`, and prefixed with `__Host-` when `COOKIE_SECURE=true`. Never store auth tokens in `localStorage` or `sessionStorage`.
   - Every `POST`, `PATCH`, and `DELETE` route under `/api` requires a valid double-submit `X-CSRF-Token` header.
   - Every authenticated route scopes data access strictly to `req.user!.id`.
3. **XSS & SSRF Safety**:
   - Bookmark and quick-link URLs MUST pass `isSafeHttpUrl` (`http:`/`https:` only).
   - Never use `dangerouslySetInnerHTML`, `innerHTML`, or native `alert()`/`confirm()`/`prompt()`.
   - Any server-side outbound HTTP request MUST use `safeFetchBytes` (blocks loopback, RFC1918, link-local/metadata IPs, and checks image magic bytes).
4. **Localhost Binding**:
   - Dev and test servers bind to `127.0.0.1` (never `0.0.0.0`).

## 3. How to Add a New Feature

1. **Schema first**: Add or extend Zod schemas and TypeScript types in `shared/src/index.ts`.
2. **Backend**:
   - Add storage helpers in `server/src/storage/userStorage.ts` (using `withLock` + `writeJsonAtomic`).
   - Add validated Express routes in `server/src/routes/` behind `requireAuth`.
3. **Frontend**:
   - Add typed API methods in `client/src/api/client.ts`.
   - Extract pure state/transform logic into `client/src/utils/` for clean unit testing.
   - Build React UI components in `client/src/components/` using Tailwind CSS and modal dialogs.
4. **Tests & Quality Gates**:
   - Add Vitest unit & integration tests (backend in `server/src/__tests__/`, frontend in `client/src/__tests__/`).
   - Run `npm run lint`, `npm run typecheck`, `npm run test:coverage` (≥ 80% threshold), and `npm run build`.
   - Update `docs/` and `README.md` if user-facing behavior or architecture changed.

## 4. Related Skills

- `.github/skills/implement-feature/SKILL.md`
- `.github/skills/write-tests/SKILL.md`
- `.github/skills/lint-and-format/SKILL.md`
- `.github/skills/code-review/SKILL.md`
