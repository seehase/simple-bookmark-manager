---

name: code-review
description: Perform a thorough code, security, testing, and documentation review for SBM (SimpleBookmarkManager) changes before merging or committing.
---

# Code Review Skill (SBM)

Use this skill to review any new feature, bug fix, or refactor in **SBM (SimpleBookmarkManager)**.

## 1. Automated Quality Gates (Run First)

Verify all gates pass locally without Docker:

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

- **Linting**: Both code (`eslint` / `prettier`) and Markdown (`markdownlint-cli2`) pass with zero errors.
- **Coverage**: Overall and changed-module coverage meets or exceeds **80%** (`lines`, `statements`, `functions`, `branches`).

## 2. Security Checklist

- **Authentication & Authorization**:
  - Every non-public `/api/*` route checks the authenticated session server-side.
  - Resource access validates ownership against `req.user.id` as close to storage access as possible.
  - Session cookies use `HttpOnly`, `SameSite=Lax`, and `Secure` (when enabled); zero tokens in `localStorage`/`sessionStorage`.
  - All state-changing endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) enforce CSRF validation.
- **Input & Output Safety**:
  - All API payloads are validated with `zod`.
  - Bookmark and quick-link URLs are restricted to `http:` and `https:` (blocking `javascript:`, `data:`, `file:`).
  - No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or native `alert()`/`confirm()`/`prompt()`.
- **Filesystem & SSRF Safety**:
  - All `userId`, `boardId`, and `listId` path segments are validated UUIDs; resolved paths are verified with `resolved.startsWith(dataRoot + path.sep)`.
  - Writes use atomic temp-file + `rename` through `UserStorageService`.
  - Outbound fetchers (`/api/favicon`, `/api/metadata`) block loopback, RFC1918 private networks, link-local/metadata IPs, and enforce size/timeout limits.
- **Secrets & Logs**:
  - No hardcoded secrets or literal fallbacks in source code; no passwords, hashes, or session/CSRF tokens logged.
  - Local dev/test servers bind strictly to `127.0.0.1` / `localhost` (never `0.0.0.0`).

## 3. Architecture & UX Checklist

- **BFF & Multi-Device Sync**: Workspace mutations update the ETag/revision so `visibilitychange` revalidation stays accurate across devices.
- **Drag & Drop**: Optimistic UI updates roll back cleanly on API failure; cross-list moves use the atomic `/api/lists/move-item` endpoint.
- **Accessibility & Responsiveness**: Keyboard shortcuts (`/`, `↑`/`↓`, `Enter`, `Esc`) work without trapping focus; layout stacks cleanly across mobile, tablet, and desktop.
- **Versioning & Docs**:
  - If user-facing behavior or architecture changed, `README.md`, `AGENT.md`, and `/docs/{user-guide,architecture,implementation}.md` are updated accordingly.
  - Commits follow Conventional Commits (`fix:`, `feat:`, `feat!:`) for SemVer releases.

## 4. Reporting Format

Group findings by severity:

1. **Blocker** (security vulnerability, data corruption risk, failing gate)
2. **Major** (broken edge case, missing test coverage, architectural drift)
3. **Minor / Nit** (readability, naming, minor UX polish)

Include exact file paths, line numbers, and concrete fix suggestions for every finding.
