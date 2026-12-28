---

name: write-tests
description: Patterns and rules for writing unit and integration tests in SBM (SimpleBookmarkManager) with >= 80% coverage.
---

# Write Tests Skill (SBM)

Use this skill when adding or updating tests in **SBM (SimpleBookmarkManager)**.

## 1. Test Stack & Locations

- **Runner**: Vitest (`vitest.config.ts`) with `@vitest/coverage-v8`.
- **Shared schema tests**: `shared/src/__tests__/*.test.ts` (Node environment).
- **Backend API & storage tests**: `server/src/__tests__/*.test.ts` using `supertest` against `createApp(config)` with an isolated `fs.mkdtemp(...)` data directory.
- **Frontend component & utility tests**: `client/src/__tests__/*.test.{ts,tsx}` using `@testing-library/react` with `// @vitest-environment jsdom` at the top of `.tsx` test files.

## 2. Rules & Conventions

1. **Localhost only**: Test configs MUST bind to `127.0.0.1` (never `0.0.0.0`) and never require Docker.
2. **Isolated filesystem**: Always create a fresh temp directory in `beforeEach` and remove it in `afterEach`.
3. **Clean DOM & mocks**: Call `cleanup()`, `clearCsrfToken()`, and `vi.restoreAllMocks()` in `afterEach` for React tests.
4. **Security test cases**: Whenever adding an endpoint or form, include negative tests for:
   - Missing/invalid CSRF token (`403`)
   - Unauthenticated access (`401`) and cross-user isolation (`404`)
   - Invalid UUID / path traversal (`400`)
   - Unsafe URLs (`javascript:`, `file:`) and SSRF private IPs (`127.0.0.1`, `169.254.169.254`, `192.168.x.x`)
5. **Coverage Gate**: Run `npm run test:coverage` and keep `lines`, `statements`, `functions`, and `branches` at **≥ 80%**.
