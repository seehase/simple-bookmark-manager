---

name: implement-feature
description: End-to-end guide and guardrails for implementing new features in SBM (SimpleBookmarkManager).
---

# Implement Feature Skill (SBM)

Follow this workflow whenever adding or extending a feature in **SBM (SimpleBookmarkManager)**.

## 1. Architecture & File Placement

- **Shared contracts & Zod schemas**: `shared/src/index.ts` (update here first so frontend and backend stay type-safe).
- **Backend storage**: `server/src/storage/userStorage.ts` (all disk mutations MUST go through `withLock` and `writeJsonAtomic`).
- **Backend routes**: `server/src/routes/*.ts` (validate all request bodies with `zod`, enforce `requireAuth`, scope all data access to `req.user!.id`).
- **Frontend API client**: `client/src/api/client.ts` (never store auth tokens in `localStorage`; use `apiFetch` for automatic CSRF header handling).
- **Frontend components**: `client/src/components/` and pure state helpers in `client/src/utils/`.

## 2. Mandatory Security Rules

1. **URLs**: Validate all bookmark and quick-link URLs with `isSafeHttpUrl` (`http:`/`https:` only).
2. **Paths**: Validate all `userId`, `boardId`, and `listId` values as strict UUIDs (`UUID_REGEX`) and resolve inside `dataRoot` via `resolveInsideRoot`.
3. **XSS**: Rely on React JSX escaping. Never use `dangerouslySetInnerHTML`, `innerHTML`, or native `alert()`/`confirm()`/`prompt()`.
4. **SSRF**: Any server-side outbound HTTP request MUST use `safeFetchBytes` from `server/src/security/safeFetch.ts`.
5. **Secrets**: Never hardcode secrets or log passwords/tokens/cookies.

## 3. Definition of Done

Before finishing any feature:

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

- All checks pass with **zero lint errors/warnings** and **≥ 80% coverage**.
- Update `docs/` and `AGENT.md` if architecture, schemas, or user-facing behavior changed.
