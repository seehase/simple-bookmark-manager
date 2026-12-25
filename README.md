# SBM — Simple Bookmark Manager

A fast, self-hosted visual bookmark manager and start page built with **Node.js, Express, React, TypeScript, Tailwind CSS, and `@dnd-kit`**. Organize links into multi-board, column-stacked lists with drag-and-drop, quick links, instant search, favicons/emojis/icons, and simple per-user JSON persistence on a mounted Docker volume.

## Features

- **Multi-Board Tabs**: Separate workspaces (e.g., *Home*, *Work*, *Homelab*) in the top bar.
- **True Column-Stacked Responsive Layout**: Lists stack tightly in 1–6 configurable columns on desktop and collapse cleanly on tablet and mobile.
- **Full Drag & Drop**:
  - Reorder bookmarks within a list.
  - Move bookmarks between any two lists (including empty lists).
  - Drag lists within and across columns.
  - Reorder Quick Links horizontally.
- **Quick Links & Unified Search**: Editable quick-link strip plus live bookmark filtering with keyboard navigation (`/`, `↑`, `↓`, `Enter`, `Esc`) and configurable web search fallback.
- **Icons & Safe Metadata**: Auto-cached favicons (SSRF-protected), custom emojis, allow-listed Lucide icons, monogram fallbacks for LAN/intranet links, and one-click page title lookup.
- **One-Click Bookmarklet & Import/Export**: Save pages from any browser without an extension; import/export JSON backups and Netscape HTML bookmarks.
- **Multi-Device Sync & Undo**: Simple folder-per-user JSON persistence, automatic `visibilitychange` + `ETag`/`304` refresh across devices, and 5-second Undo toasts on deletes.
- **PWA Ready**: Includes `manifest.json` for mobile "Add to Home Screen".

## How to Run (Run It Now)

- **Locally (no Docker)**:

  ```bash
  cp .env.local.example .env.local && npm install && npm run dev
  ```

  Open `http://localhost:5173` (backend runs on `http://127.0.0.1:3333`).

- **Docker Compose**:

  ```bash
  docker compose up -d --build
  ```

  Open `http://localhost:8333` (data volume persisted in `./data:/data`).

## Quick Start (Docker Compose)

```bash
docker compose up -d --build
```

Open `http://localhost:8333` in your browser. All user accounts, configs, and bookmark lists are stored in `./data` (mounted to `/data` inside the container).

## Local Development (Without Docker)

Requires **Node.js 22+**.

```bash
cp .env.local.example .env.local
npm install
npm run dev
```

- **Backend**: `http://127.0.0.1:3333`
- **Frontend (Vite + `/api` proxy)**: `http://localhost:5173`

Pre-configured IDE run configurations loading `.env.local` are included for:

- **VS Code & Antigravity**: `.vscode/launch.json` and `.vscode/tasks.json`
- **IntelliJ IDEA / WebStorm**: `.run/*.run.xml`

## Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run backend (`127.0.0.1:3333`) and frontend (`127.0.0.1:5173`) concurrently |
| `npm run lint` | Run ESLint, Prettier check, and `markdownlint-cli2` |
| `npm run lint:fix` | Auto-fix lint and formatting issues |
| `npm run typecheck` | Run TypeScript type checks across `shared`, `server`, and `client` |
| `npm run test` | Run Vitest unit & integration tests (no Docker required) |
| `npm run test:coverage` | Run tests and enforce **≥ 80% coverage** |
| `npm run build` | Run lint, typecheck, and build production bundles |
| `npm run build:docker` | Build and tag local Docker image with current SemVer |
| `npm run version:patch` | Bump SemVer (`patch`, `minor`, or `major`) across all workspace packages |

## Environment Variables

| Variable | Default (Dev / Docker) | Description |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` / `0.0.0.0` | Server bind address |
| `PORT` | `3333` | Backend HTTP port (Docker maps `8333:3333`) |
| `CLIENT_PORT` | `5173` | Vite dev server port (local dev only) |
| `DATA_DIR` | `./data-local` / `/data` | Directory for JSON persistence and favicon cache |
| `REGISTRATION_MODE` | `invite` | `invite` (default — requires invite code) or `open` |
| `INVITE_EXPIRY_DAYS` | `7` | Number of days before unused invite codes expire (`1`–`365`) |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS reverse proxy (enables `__Host-` cookies) |
| `CORS_ORIGIN` | `http://localhost:5173` | Trusted frontend origin |
| `SESSION_SECRET` | auto-generated | Optional 32+ char secret (persisted to `<DATA_DIR>/.session-secret` if unset) |

## Documentation

- [User Guide](docs/user-guide.md)
- [Local Container Testing (Docker & Podman)](docs/local-container.md)
- [vServer Deployment Guide (Docker + GHCR + HTTPS)](docs/vserver-deployment.md)
- [Architecture](docs/architecture.md)
- [Implementation & Developer Guide](docs/implementation.md)
- [Agent Handbook](AGENT.md)

## License

See [LICENSE](LICENSE).
