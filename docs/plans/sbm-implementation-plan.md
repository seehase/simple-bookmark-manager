# SBM (SimpleBookmarkManager) — Implementation Plan

## 1. Functional & UI Specification

### 1.1 Core Hierarchy & Features

SBM (SimpleBookmarkManager) is a visual 2D bookmark start-page built around a **Boards → Columns → Categories (Lists) → Bookmark Items** hierarchy:

| Area                              | Planned Implementation                                                                                                                                                                                                                                                                                                                                                                                                                          |
| :-------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Top Header**                    | **Top Bar** containing: (1) **Board tabs** (e.g., _Home_, _Work_, _Homelab_ — compact/minimal when only 1 board exists), (2) **Quick-Links strip** (editable, draggable icon/emoji+label shortcuts), (3) **Unified Search bar** (instant live filter across all lists/bookmarks + keyboard navigation + Enter to search configured web search engine), (4) **Actions** (Add List, Theme toggle, Import/Export, Settings & Bookmarklet, Logout). |
| **Workspace Layout**              | **True Column-Stacked Responsive Layout** storing ordered list IDs per column (`columns: string[][]` per board, e.g., 4 columns on desktop), collapsing cleanly to 2 columns on tablet and 1 column on mobile. Lists can be dragged within a column or across columns without empty row gaps.                                                                                                                                                   |
| **Lists (Categories)**            | **Editable Lists** with inline/modal title editing, optional emoji/icon, customizable title accent color, collapse/expand toggle, "Open all links" action, delete with confirmation/5-second **Undo toast**, and drag handle to reorder across columns.                                                                                                                                                                                         |
| **Bookmark Items**                | **Bookmark Rows** with `16×16` favicon, custom **emoji**, or **`lucide-react` icon** (plus clean letter-monogram fallback for intranet/LAN links), clickable title (`http:`/`https:` only, `rel="noopener noreferrer"`), optional auto-fetched page title on URL paste, hover edit/delete buttons (with 5-second Undo toast), and drag handle.                                                                                                  |
| **Drag & Drop**                   | Full pointer + keyboard drag & drop via `@dnd-kit`: (1) reorder bookmarks inside a list, (2) move bookmarks between any two lists (including empty lists), (3) drag lists within and across columns, and (4) reorder quick-links and boards.                                                                                                                                                                                                    |
| **Quick Capture & Start Page UX** | **One-Click Browser Bookmarklet** (works in Chrome, Safari, Firefox, mobile with zero extension setup via `/?addUrl=...&addTitle=...`), **Keyboard-First navigation** (`/` search, `↑`/`↓` select, `Enter` open, `Esc` clear), and **PWA `manifest.json`** for mobile "Add to Home Screen".                                                                                                                                                     |
| **Account & Sync**                | **Self-hosted Docker app** with simple per-user JSON files on a mounted volume, plus lightweight **`visibilitychange` + `ETag`/`304`** auto-refresh so changes stay synced across desktop, tablet, and phone.                                                                                                                                                                                                                                   |

---

## 2. Recommended Tech Stack

A **single-container TypeScript monorepo** (BFF pattern: Node.js backend serves both `/api/*` and the compiled React SPA from the same origin):

- **Frontend (`client/`)**:
  - **React 19 + TypeScript + Vite** (with minimal PWA `manifest.json`)
  - **Tailwind CSS** for clean, responsive Light/Dark UI
  - **`@dnd-kit/core` + `@dnd-kit/sortable`** for smooth, accessible multi-container drag & drop (items within lists, items across lists, and lists across columns)
  - **`lucide-react`** for crisp UI & optional custom bookmark/list icons
- **Backend (`server/`)**:
  - **Node.js 22 LTS + Express + TypeScript**
  - **File-based JSON persistence** (no external DB needed) using atomic writes (`temp` + `rename`)
  - **`zod`** for strict request and disk-schema validation
  - **`argon2`** for memory-hard password hashing (`Argon2id`)
  - **`helmet`**, **`express-rate-limit`**, **`cookie-parser`**, and custom CSRF middleware
- **Containerization**:
  - Multi-stage `Dockerfile` (non-root `node` user)
  - `docker-compose.yml` with a configurable mounted `/data` volume

---

## 3. Data Persistence Design (JSON Volume)

A **folder-per-user with one JSON file per bookmark list + `config.json`** gives atomic per-list updates, human-readable backups, and easy volume mounting:

```text
/data/
├── .session-secret                # Auto-generated 32-byte random hex if SESSION_SECRET env is unset (mode 0600)
├── users.json                     # Auth registry: [{ id, username, passwordHash, role, createdAt }]
├── sessions.json                  # Active server-side sessions (tokenHash, userId, expiresAt)
├── cache/
│   └── favicons/                  # Cached validated favicons keyed by hostname hash
└── users/
    └── <userId>/                  # Server-generated UUID (never raw username in filesystem paths)
        ├── config.json            # User settings, quickLinks[], boards[] (with column-stacked list IDs)
        └── lists/
            ├── <listId-1>.json    # Individual bookmark list
            └── <listId-2>.json
```

### 3.1 JSON Schemas

**`config.json`**

```json
{
  "schemaVersion": 1,
  "theme": "system",
  "columnCount": 4,
  "openLinksInNewTab": true,
  "searchEngine": {
    "name": "DuckDuckGo",
    "urlTemplate": "https://duckduckgo.com/?q=%s"
  },
  "quickLinks": [
    {
      "id": "ql-uuid-1",
      "title": "GitHub",
      "url": "https://github.com",
      "icon": { "type": "auto", "value": "" }
    }
  ],
  "activeBoardId": "board-uuid-1",
  "boards": [
    {
      "id": "board-uuid-1",
      "title": "Home",
      "columns": [["list-uuid-1", "list-uuid-3"], ["list-uuid-2"], [], []]
    }
  ]
}
```

**`lists/<listId>.json`**

```json
{
  "id": "list-uuid-1",
  "title": "Development",
  "color": "#3b82f6",
  "icon": { "type": "lucide", "value": "code-2" },
  "collapsed": false,
  "items": [
    {
      "id": "item-uuid-1",
      "title": "MDN Web Docs",
      "url": "https://developer.mozilla.org",
      "icon": { "type": "auto", "value": "" }
    },
    {
      "id": "item-uuid-2",
      "title": "Home NAS",
      "url": "http://192.168.0.10",
      "icon": { "type": "emoji", "value": "🖥️" }
    }
  ]
}
```

> **Icon types**: `"auto"` (favicon proxy + monogram fallback), `"emoji"` (single Unicode emoji), `"lucide"` (allow-listed `lucide-react` icon name).

### 3.2 Concurrency & Atomicity

- All writes go through a `UserStorageService` that serializes writes per `userId` (in-memory async mutex queue) and writes to `<file>.tmp.<rand>` followed by `fs.rename()` so a crash or power loss never leaves half-written JSON.
- All `userId`, `boardId`, and `listId` values are strict UUIDv4s validated against `/^[0-9a-f-]{36}$/i`, and every resolved path is checked against `resolved.startsWith(dataRoot + path.sep)`.

---

## 4. Authentication & Multi-Device Strategy

### Recommended Approach: Username + Password (`Argon2id`) + Server-Side `HttpOnly` Session Cookies

This directly satisfies "simple, reusable across different devices, encrypted credentials, and if valid load config from file" while adhering to web security best practices:

1. **Password Storage**: Hash passwords with **Argon2id** (unique per-user salt). Plaintext passwords are never stored or logged. Enforce strong passwords (minimum 12 characters recommended, minimum 8 enforced, up to 128 characters, all characters allowed without arbitrary class restrictions).
2. **Multi-Device Reuse & Live Sync**:
   - All sessions and bookmark JSON files live in the container's mounted `/data` volume, so signing in from desktop, laptop, tablet, or phone immediately loads the same `config.json` and `lists/*.json`.
   - `GET /api/workspace` returns a strong `ETag` (computed from workspace revision/mtimes). When a tab regains focus (`document.visibilityState === 'visible'`), the client revalidates with `If-None-Match` (`304 Not Modified` if unchanged, instant refresh if edited on another device).
3. **Session Cookies**:
   - Server generates a cryptographically random 32-byte session ID (`crypto.randomBytes(32)`), stores its SHA-256 hash in `/data/sessions.json` with a sliding/absolute expiry (e.g., 7 days idle / 30 days max — never infinite).
   - Cookie attributes: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` (enabled when `COOKIE_SECURE=true` behind HTTPS/reverse proxy; `__Host-sid` prefix when `Secure` is active).
   - Logout invalidates all active sessions for the user (or current session + "Log out all devices" option) and triggers a full client state reset + redirect to `/login`.
4. **CSRF Protection**: Double-submit or synchronizer CSRF token required via `X-CSRF-Token` header on all state-changing routes (`POST`, `PUT`, `PATCH`, `DELETE`, including `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`).
5. **Self-Hosted Access Control**:
   - `ALLOW_REGISTRATION` env var (`true` by default on first boot, or `first-only` so once you create your account(s), public signups can be disabled).
   - First registered user receives `role: "admin"`.
6. **Future Auth Enhancements** (`TODO(security)`):
   - `TODO(security)`: Add optional OIDC/OAuth2 provider support (e.g., Authelia, Authentik, Google) for SSO.
   - `TODO(security)`: Add optional TOTP-based MFA.
   - `TODO(security)`: Add leaked-password check (e.g., Have I Been Pwned k-anonymity API) at registration/password change.

---

## 5. API Design (REST)

All `/api/*` endpoints (except `/api/health`, `/api/auth/csrf`, `/api/auth/login`, `/api/auth/register`) require an authenticated session and enforce strict resource ownership (`req.user.id`).

| Method   | Endpoint                  | Purpose                                                                                                      |
| :------- | :------------------------ | :----------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/health`             | Container healthcheck (`{ status: "ok" }`)                                                                   |
| `GET`    | `/api/auth/csrf`          | Issue/refresh CSRF token                                                                                     |
| `POST`   | `/api/auth/register`      | Create user + seed starter `config.json` (default board) & sample lists                                      |
| `POST`   | `/api/auth/login`         | Authenticate user, set `HttpOnly` session cookie                                                             |
| `POST`   | `/api/auth/logout`        | Invalidate session(s) and clear cookie                                                                       |
| `GET`    | `/api/auth/me`            | Return current user metadata (`id`, `username`, `role`)                                                      |
| `GET`    | `/api/workspace`          | Load full user `config.json` + all `lists/*.json`; supports `ETag` / `If-None-Match` (`304`)                 |
| `PATCH`  | `/api/config`             | Update theme, `columnCount`, `openLinksInNewTab`, `searchEngine`, `quickLinks`, `activeBoardId`, or `boards` |
| `POST`   | `/api/boards`             | Create a new board tab                                                                                       |
| `PATCH`  | `/api/boards/:boardId`    | Rename board or update its `columns: string[][]` list layout                                                 |
| `DELETE` | `/api/boards/:boardId`    | Delete a board (and optionally its lists or move lists to default board)                                     |
| `POST`   | `/api/lists`              | Create a new bookmark list (`lists/<listId>.json` + insert into target board column)                         |
| `PATCH`  | `/api/lists/:listId`      | Rename list, change color/icon, toggle collapsed, or replace/reorder items                                   |
| `DELETE` | `/api/lists/:listId`      | Delete list file and remove from its board column                                                            |
| `POST`   | `/api/lists/move-item`    | Atomic cross-list drag-and-drop move (`sourceListId`, `targetListId`, `itemId`, `targetIndex`)               |
| `GET`    | `/api/favicon?domain=...` | Safe cached favicon resolver with strict SSRF protection                                                     |
| `GET`    | `/api/metadata?url=...`   | Safe SSRF-protected HTML `<title>` lookup for auto-filling bookmark titles on URL paste                      |
| `GET`    | `/api/export`             | Export all boards & bookmarks as JSON backup or Netscape HTML                                                |
| `POST`   | `/api/import`             | Import Netscape HTML / JSON bookmarks (validated & size-limited)                                             |

---

## 6. Safe Favicon, Icon & Page-Title Handling

- **Custom Icons & Emoji**: Both lists and bookmarks support `icon.type`:
  - `"auto"` — fetches favicon via `/api/favicon`, falling back to a colored monogram badge if unavailable.
  - `"emoji"` — renders a single validated emoji (great for LAN/NAS/homelab services without public favicons).
  - `"lucide"` — renders an icon from an allow-listed set of `lucide-react` icons.
- **SSRF-Protected Outbound Fetcher** (shared by `/api/favicon` and `/api/metadata`):
  - Validates URL protocol (`http:` / `https:` only).
  - Resolves DNS before connecting and blocks loopback (`127.0.0.0/8`, `::1`), RFC1918 private ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud metadata (`169.254.0.0/16`, `fe80::/10`), and disables unsafe redirects to private IPs.
  - Enforces strict timeout (3s) and response size limits (64 KB for favicons, 128 KB head-only read for `<title>` extraction).
  - For favicons: validates image magic bytes (ICO/PNG/WebP/GIF — no raw SVG execution), caches under `/data/cache/favicons/`, and serves with `X-Content-Type-Options: nosniff`.
  - For `<title>`: strips/decodes plain text safely on the server; React escapes it on render.

---

## 7. Local Development (No Docker) & Docker Deployment

### 7.1 Local Development & Testing Without Docker

The app **must** run and be testable directly on the host machine (Node.js 22+) without Docker:

- **Environment Configuration (`.env.local`)**:
  - Provide `.env.local.example` in the repo root (and ensure `.env.local` is listed in `.gitignore`).
  - Backend loads `.env.local` automatically in non-production mode (via Node's `--env-file-if-exists=.env.local` or `dotenv` loading `.env.local`).
  - Default local settings:

    ```dotenv
    NODE_ENV=development
    HOST=127.0.0.1
    PORT=3333
    CLIENT_PORT=5173
    DATA_DIR=./data-local
    ALLOW_REGISTRATION=true
    COOKIE_SECURE=false
    CORS_ORIGIN=http://localhost:5173
    ```

  - **Localhost Binding**: Both the Express backend (`127.0.0.1:3333`) and Vite frontend (`127.0.0.1:5173`) bind strictly to `127.0.0.1` / `localhost` during local development and testing (never `0.0.0.0`).
  - **Dev Proxy**: Vite proxies `/api/*` requests to `http://127.0.0.1:3333` so frontend & backend share a single origin locally (matching production cookie & CSRF behavior with zero CORS issues).
- **Root Scripts (`package.json`)**:
  - `npm run dev` — runs backend (`tsx watch`) and frontend (`vite`) concurrently.
  - `npm run dev:server` / `npm run dev:client` — runs each process independently.
  - `npm test` — runs backend & frontend unit/integration tests against an isolated temp data dir on `127.0.0.1`.
- **IDE Run Configurations (using `.env.local`)**:
  - **VS Code & Antigravity** (`.vscode/launch.json` & `.vscode/tasks.json`):
    - `Backend (Dev)` — launches `server` with `tsx watch`, `envFile: "${workspaceFolder}/.env.local"`, debugger attached.
    - `Frontend (Vite Dev)` — launches `client` Vite dev server with `envFile: "${workspaceFolder}/.env.local"`.
    - `Full Stack (Backend + Frontend)` — compound launch configuration starting both together.
    - `Run Tests` — task/launch config for local test execution.
  - **IntelliJ IDEA / WebStorm** (`.run/` shared run configurations):
    - `.run/Backend (Dev).run.xml` — npm/Node run configuration loading `.env.local` (`dev:server`).
    - `.run/Frontend (Dev).run.xml` — npm run configuration loading `.env.local` (`dev:client`).
    - `.run/Full Stack (Dev).run.xml` — Compound run configuration launching Backend + Frontend together.
    - `.run/Tests.run.xml` — npm `test` run configuration.

### 7.2 Docker & `docker-compose.yml` Architecture

### Multi-Stage `Dockerfile`

1. **Stage 1 (`builder`)**: `node:22-alpine`, installs dependencies for `client/` and `server/`, runs `vite build` and `tsc`.
2. **Stage 2 (`runtime`)**: `node:22-alpine`, copies compiled `server/dist`, production `node_modules`, and `client/dist`, sets `USER node`, exposes `3333`, defines `VOLUME ["/data"]`, and adds `HEALTHCHECK`.

### `docker-compose.yml`

```yaml
services:
  bookmark-manager:
    build: .
    container_name: simple-bookmark-manager
    restart: unless-stopped
    ports:
      - "8333:3333"
    environment:
      - NODE_ENV=production
      - PORT=3333
      - DATA_DIR=/data
      - ALLOW_REGISTRATION=true
      - COOKIE_SECURE=false # Set to true when served behind HTTPS reverse proxy
      # - SESSION_SECRET=...       # Optional; auto-generated in /data/.session-secret if omitted
    volumes:
      - ./data:/data
```

---

## 8. Build Scripts, CI/CD, Semantic Versioning, Testing & Documentation

### 8.1 Semantic Versioning (Backend & Frontend)

- Maintain synchronized **SemVer** (`MAJOR.MINOR.PATCH`, starting at `0.1.0`) across root `package.json`, `server/package.json`, and `client/package.json`.
- **Runtime Visibility**:
  - Backend reads its `package.json` version and returns `{ status: "ok", version }` on `GET /api/health` and logs it on startup.
  - Frontend injects `__APP_VERSION__` via Vite at build time and displays both **Frontend** and **Backend** versions in the Settings modal / footer.
- **Automatic & Local SemVer Bumps**:
  - **Local script**: `scripts/bump-version.mjs` wired to `npm run version:patch`, `npm run version:minor`, and `npm run version:major` to bump all three `package.json` files cleanly without auto-committing.
  - **GitHub Actions Release (`.github/workflows/release.yml`)**: Uses **Conventional Commits** (`fix:` → patch, `feat:` → minor, `feat!:` / `BREAKING CHANGE:` → major) with `release-please` to automatically compute the next SemVer, bump all `package.json` files, update `CHANGELOG.md`, tag the release, and optionally build/push the Docker image to GHCR (`ghcr.io/<owner>/simple-bookmark-manager:<version>` + `latest`).

### 8.2 Build Scripts, Linting (Code & Markdown) & GitHub CI

- **Code & Markdown Linting**:
  - **Code**: ESLint (`eslint.config.mjs` with `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`) + Prettier check (`.prettierrc`).
  - **Markdown**: `markdownlint-cli2` (`.markdownlint.jsonc`) covering `README.md`, `AGENT.md`, `docs/**/*.md`, and `.github/**/*.md`.
  - **Scripts**: `npm run lint` (`lint:code` + `lint:md`), `npm run lint:code`, `npm run lint:md`, `npm run lint:fix`, and `npm run typecheck`.
- **Local Build Scripts**:
  - `npm run build` — runs `npm run lint` (code + Markdown) and TypeScript type-checking (`tsc --noEmit`), then builds `client/` (Vite) and `server/` (TypeScript) into production `dist/` bundles ready for `npm start` or Docker.
  - `npm run build:docker` — builds and tags the Docker image with the current `package.json` version + `latest`.
- **GitHub CI (`.github/workflows/ci.yml`)**:
  - Runs on every push and pull request: installs dependencies, runs `npm run lint` (code + Markdown), runs `npm run typecheck`, executes unit & integration tests with the **≥ 80% coverage gate**, runs `npm run build`, and verifies `docker build` succeeds.

### 8.3 Testing & Coverage Requirement (≥ 80%)

- Use **Vitest** + **Supertest** (backend API, storage, auth, CSRF, SSRF, import/export) and **Vitest** + **React Testing Library** (frontend components, search, drag-and-drop state, modals).
- Enforce a **minimum 80% test coverage threshold** (`lines`, `statements`, `functions`, `branches` via `@vitest/coverage-v8`) in both `npm run test:coverage` and GitHub CI.
- All local and CI tests run without Docker, using isolated temporary data directories and binding test servers strictly to `127.0.0.1`.

### 8.4 Documentation, `AGENT.md`, `README.md` & `.github/skills/`

- **`README.md`**: Complete project overview, screenshots/feature list, quick start for **Docker Compose** (`8333:3333`) and **Local Dev without Docker** (`.env.local`, `127.0.0.1:3333` / `5173`), IDE run config instructions, environment variable reference, testing/coverage commands, SemVer workflow, and links to `/docs/`.
- **`AGENT.md`** (repo root): Concise engineering & AI-agent handbook documenting the repository structure, BFF architecture, JSON storage invariants, auth/CSRF/SSRF security rules, drag-and-drop state model, and step-by-step recipes for adding new API endpoints, UI features, and tests cleanly.
- **Documentation under `/docs/`**:
  - `docs/user-guide.md` — End-user guide (registration/login, multi-device sync, boards/columns/lists, quick links, drag & drop, keyboard shortcuts, bookmarklet setup, import/export, themes).
  - `docs/architecture.md` — System architecture (BFF pattern, folder-per-user JSON persistence & atomic writes, `ETag` sync, security model, SSRF-safe fetcher, Docker layout).
  - `docs/implementation.md` — Developer guide (local dev without Docker, `.env.local`, VS Code/Antigravity & IntelliJ run configs, adding features, build scripts, SemVer release flow, test & coverage conventions).
- **Agent Skills under `.github/skills/`**:
  - `.github/skills/implement-feature/SKILL.md` — Step-by-step workflow and guardrails for implementing new features (shared types, Zod validation, atomic `UserStorageService` usage, React/Tailwind/`@dnd-kit` conventions, security checklist).
  - `.github/skills/write-tests/SKILL.md` — Testing workflow and conventions (Vitest, Supertest, React Testing Library, `127.0.0.1` binding, isolated temp `DATA_DIR`, mocking outbound HTTP safely, maintaining ≥ 80% coverage).
  - `.github/skills/lint-and-format/SKILL.md` — Code (ESLint/Prettier) and Markdown (`markdownlint-cli2`) linting commands, configuration, and zero-warning rules _(created)_.
  - `.github/skills/code-review/SKILL.md` — Structured review checklist covering automated gates, security, architecture, UX, test coverage (≥ 80%), and docs parity _(created)_.

---

## 9. Implementation Phases

### Phase 1: Project Scaffolding, Local Dev Setup & Core Infrastructure

- Initialize workspace structure (`client/`, `server/`, `shared/` types, root `package.json` scripts for `dev`, `dev:server`, `dev:client`, `lint`, `lint:code`, `lint:md`, `lint:fix`, `typecheck`, `build`, `build:docker`, `test`, `test:coverage`, `version:patch|minor|major`).
- Configure ESLint (`eslint.config.mjs`), Prettier (`.prettierrc`), and `markdownlint-cli2` (`.markdownlint.jsonc`) and wire `npm run lint` into `npm run build`.
- Add `scripts/bump-version.mjs`, `.env.local.example`, `.gitignore` rules for `.env.local` and `data-local/`, Vite `/api` dev proxy, and IDE run configs for **VS Code / Antigravity** (`.vscode/launch.json`, `.vscode/tasks.json`) and **IntelliJ / WebStorm** (`.run/*.run.xml`).
- Set up Express + TypeScript server (binding to `127.0.0.1` by default in dev/test, port `3333`) with `helmet`, strict CSP, CORS, `express-rate-limit`, structured logging (redacting secrets), and `/api/health` (returning backend version).
- Implement `UserStorageService` with UUID path guards, atomic writes, per-user write locking, and workspace `ETag` computation.

### Phase 2: Authentication & Session Management

- Implement `/api/auth/*` (`register`, `login`, `logout`, `me`, `csrf`) with `argon2` hashing, `HttpOnly` session cookies, CSRF validation, and starter board seeding for new users.
- Build React Login / Register views with strong-password feedback and clean error handling (no native `alert()`/`confirm()`).

### Phase 3: Multi-Board Column UI, Quick Links & CRUD

- Build Top Bar:
  - **Board Tabs** (switch, add, rename, delete boards).
  - Editable **Quick-Links** bar (add/edit/delete shortcuts with auto/emoji/lucide icons).
  - **Search Bar** with instant filtering across lists & bookmarks + Enter to launch web search.
  - Theme toggle (Light/Dark) and user/settings menu (showing Frontend & Backend versions).
- Build **True Column-Stacked Board**:
  - Render `columns: string[][]` vertically stacked lists (adapting responsively to 2 columns on tablet and 1 on mobile).
  - Create, rename, color-pick, icon-pick, collapse, and delete lists (with 5-second **Undo toast**).
  - Add, edit, and delete bookmark items with URL validation (`http://` and `https://` only), icon picker (auto favicon / emoji / lucide), and 5-second **Undo toast**.
  - Hook up `visibilitychange` workspace revalidation (`ETag`/`304`) for automatic cross-device sync.

### Phase 4: Drag & Drop (`@dnd-kit`)

- Reorder bookmarks within a single list (optimistic UI update + `PATCH /api/lists/:listId`).
- Move bookmarks across different lists, including dropping into empty lists (optimistic UI update + atomic `POST /api/lists/move-item`).
- Drag lists within a column and across different columns (`PATCH /api/boards/:boardId` updating `columns: string[][]`).
- Reorder Quick-Links and Board Tabs (`PATCH /api/config`).

### Phase 5: Bookmarklet, Keyboard UX, Metadata/Favicon Proxy, Import/Export & PWA

- Implement shared SSRF-protected fetcher for `/api/favicon` (+ disk cache) and `/api/metadata` (auto-fetch page `<title>` button in Add Bookmark modal).
- Add **Keyboard-First UX** (`/` focuses search, `↑`/`↓` navigates filtered results, `Enter` opens selected bookmark or runs web search, `Esc` clears/closes modals).
- Add **One-Click Bookmarklet** generator in Settings + query-param handler (`/?addUrl=...&addTitle=...`) that opens the pre-filled Add Bookmark modal after authenticating.
- Add JSON & Netscape HTML bookmark export/import.
- Add minimal PWA `manifest.json` + app icons for mobile "Add to Home Screen".

### Phase 6: Testing (≥ 80% Coverage), CI/CD, Dockerization & Documentation

- Complete backend & frontend Vitest suites and verify **≥ 80% coverage** across lines, statements, functions, and branches.
- Add `.github/workflows/ci.yml` and `.github/workflows/release.yml` (Conventional Commits SemVer + Docker build).
- Write multi-stage `Dockerfile`, `.dockerignore`, and `docker-compose.yml` (`8333:3333`).
- Write `README.md`, `AGENT.md`, `.github/skills/implement-feature/SKILL.md`, `.github/skills/write-tests/SKILL.md`, and `/docs/` (`user-guide.md`, `architecture.md`, `implementation.md`).
- Verify volume persistence across container restarts and rebuilds.

---

## 10. Verification Plan

### 10.1 Functional Verification

1. **Local Dev (No Docker)**: Copy `.env.local.example` → `.env.local`, run `npm run dev` (and verify VS Code/Antigravity & IntelliJ run configs), confirm backend listens on `127.0.0.1:3333`, frontend on `http://localhost:5173`, `/api/health` proxies cleanly and returns the current SemVer, and `npm run test:coverage` passes with **≥ 80% coverage** without Docker.
2. **Build, Linting & Versioning**: Run `npm run lint` (verify both code ESLint/Prettier and Markdown `markdownlint-cli2` pass with zero errors), run `npm run version:patch` (confirm root, `server/`, and `client/` versions stay in sync), run `npm run build` and `npm start` locally, and verify Frontend & Backend versions display in Settings.
3. **Auth & Multi-Device Sync**: Register user, log in from two separate browser sessions, edit a bookmark in Session A, switch focus to Session B and verify `visibilitychange` + `ETag` updates Session B automatically; verify logout invalidates session.
4. **Boards, Columns & CRUD**: Create/switch/rename/delete boards, quick links, lists, and bookmarks (including emoji/lucide icons and Undo toast recovery); restart server/container and verify all JSON files in `/data` remain intact and reload cleanly.
5. **Drag & Drop**:
   - Drag bookmark up/down within the same list → order persists after reload.
   - Drag bookmark from List A to List B (and into an empty List C) → both list JSON files update atomically and persist after reload.
   - Drag List A from Column 1 to Column 3 → `boards[].columns` in `config.json` persists after reload.
6. **Search, Keyboard UX & Bookmarklet**:
   - Press `/`, type a query, use `↑`/`↓` + `Enter` to open a bookmark; test Enter with no selection to launch configured web search.
   - Visit `/?addUrl=https://example.com&addTitle=Example` and confirm Add Bookmark modal pre-fills safely.
   - Test responsive stacking at mobile (`375px`), tablet (`768px`), and desktop (`1440px`).
7. **Docker Compose**: Run `docker compose up --build` (port `8333`), create bookmarks, run `docker compose down && docker compose up`, verify data persists in the mounted `./data` volume.
8. **Docs & Repo Artifacts**: Confirm `README.md`, `AGENT.md`, `.github/skills/*`, `.github/workflows/*`, and `/docs/{user-guide,architecture,implementation}.md` are complete and accurate.

### 10.2 Security Verification

- **Local Test Binding**: During automated and local testing, bind the test server strictly to `127.0.0.1` / `localhost` (never `0.0.0.0`).
- **XSS & URL Safety**: Attempt saving bookmark titles with `<script>alert(1)</script>`, URLs with `javascript:alert(1)`, and bookmarklet query params `/?addUrl=javascript:alert(1)` — verify React escapes titles as plain text and backend/frontend reject non-`http:`/`https:` URLs.
- **CSP & Security Headers**: Verify responses include strict `Content-Security-Policy` (no `unsafe-inline`/`unsafe-eval`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Cache-Control: no-store` on authenticated API responses.
- **Auth, Cookies & CSRF**:
  - Verify session cookie has `HttpOnly` and `SameSite=Lax` (and `Secure` when enabled), and zero auth tokens are written to `localStorage`/`sessionStorage`.
  - Verify state-changing requests (`POST`/`PATCH`/`DELETE`) without a valid `X-CSRF-Token` are rejected with `403`.
  - Verify rate limiting triggers on repeated failed logins.
  - Verify User A cannot read or modify User B's boards or lists even if given User B's `boardId`/`listId`.
- **Path Traversal & File Security**: Attempt `../` payloads in `listId`, `boardId`, or import filenames — verify strict UUID validation and boundary checks reject them before any `fs` call.
- **SSRF Protection**: Verify `/api/favicon` and `/api/metadata` reject `127.0.0.1`, `169.254.169.254`, `192.168.x.x`, and `file://` URLs.
- **Secrets & Logs**: Confirm no hardcoded secrets exist in source code and no passwords, hashes, or session/CSRF tokens appear in server logs.
