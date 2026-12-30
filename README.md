# SBM — Simple Bookmark Manager

> **100% Free & Open Source (MIT) · No Ads · No Tracking · No Email Required**
>
> Uses only strictly necessary first-party session & CSRF cookies when signed in — zero analytics, zero third-party cookies.

**DEMO** at <https://simple-bookmark-manager.de/>

A fast, self-hosted visual bookmark manager and start page built with **Node.js, Express, React, TypeScript, Tailwind CSS, and `@dnd-kit`**. Organize links into multi-board, column-stacked lists with drag-and-drop, quick links, instant search, favicons/emojis/icons, and simple per-user JSON persistence on a mounted Docker volume.

![SBM Screenshot](docs/img/example.png)

## Features

- **Offline Start Page Export (Static HTML)**: Export any single board or all boards as a **self-contained, single-file HTML start page** (`file://`-ready) with embedded base64/SVG icons, optional Quick Links and offline search filter, light/dark theme, and zero external dependencies or edit chrome.
- **Multi-Language Support (`en`, `de`, `fr`, `es`, `nl`)**: Built-in extensible localization for the UI, Help & Docs, and optional Legal pages, selectable in user preferences or on the landing page.
- **Multi-Board Tabs**: Separate workspaces (e.g., _Home_, _Work_, _Homelab_) in the top bar with drag-and-drop tab reordering and **Move / Copy List** across boards.
- **True Column-Stacked Responsive Layout**: Lists stack tightly in 1–6 configurable columns on desktop and collapse cleanly on tablet and mobile.
- **Full Drag & Drop**:
  - Reorder board tabs horizontally.
  - Reorder bookmarks within a list and move them between any two lists (including empty lists).
  - Drag lists within and across columns (including empty columns).
  - Reorder Quick Links horizontally.
  - Drag deleted bookmarks and lists directly out of the **Trash Drawer** back onto any list or column.
- **Safe Delete Confirmation & Trash**: Deleting a board or list prompts for confirmation; deleted bookmarks, lists, and boards are archived to per-user **Trash** (accessible from the top bar with a live badge) for one-click or drag-and-drop restore.
- **Quick Links & Unified Search**: Editable quick-link strip plus live bookmark filtering with keyboard navigation (`/`, `↑`, `↓`, `Enter`, `Esc`) and configurable web search fallback.
- **Icons & Safe Metadata**: Global host-keyed favicon cache (SSRF-protected, with cached monogram SVGs for intranet/missing icons and admin cache refresh), per-user alternative icon URLs and private icon uploads, custom emojis, allow-listed Lucide icons, and one-click page title lookup.
- **Invite-Only Registration & Multi-User Isolation**: Defaults to `REGISTRATION_MODE=invite` with a one-time empty-instance bootstrap invite and expiring user-generated invite codes.
- **One-Click Bookmarklet & Import/Export**: Save pages from any browser without an extension; import/export JSON backups and multi-board / Chrome Netscape HTML bookmarks.
- **Multi-Device Sync & Undo**: Simple folder-per-user JSON persistence, automatic `visibilitychange` + `ETag`/`304` refresh across devices, and 5-second Undo toasts.
- **PWA Ready**: Includes `manifest.json` for mobile and desktop "Install App" support.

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

| Command                 | Description                                                                 |
| :---------------------- | :-------------------------------------------------------------------------- |
| `npm run dev`           | Run backend (`127.0.0.1:3333`) and frontend (`127.0.0.1:5173`) concurrently |
| `npm run lint`          | Run Biome lint and formatting checks (code + Markdown)                      |
| `npm run lint:fix`      | Auto-fix lint and formatting issues                                         |
| `npm run typecheck`     | Run TypeScript type checks across `shared`, `server`, and `client`          |
| `npm run test`          | Run Vitest unit & integration tests (no Docker required)                    |
| `npm run test:coverage` | Run tests and enforce **≥ 80% coverage**                                    |
| `npm run build`         | Run lint, typecheck, and build production bundles                           |
| `npm run build:docker`  | Build and tag local Docker image with current SemVer                        |
| `npm run version:patch` | Bump SemVer (`patch`, `minor`, or `major`) across all workspace packages    |

## Environment Variables

| Variable                | Default (Dev / Docker)                   | Description                                                                                                                                        |
| :---------------------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HOST`                  | `127.0.0.1` / `0.0.0.0`                  | Server bind address                                                                                                                                |
| `PORT`                  | `3333`                                   | Backend HTTP port (Docker maps `8333:3333`)                                                                                                        |
| `CLIENT_PORT`           | `5173`                                   | Vite dev server port (local dev only)                                                                                                              |
| `DATA_DIR`              | `./data-local` / `/data`                 | Directory for JSON persistence and favicon cache                                                                                                   |
| `REGISTRATION_MODE`     | `invite`                                 | `invite` (default — requires invite code) or `open`                                                                                                |
| `INVITE_EXPIRY_DAYS`    | `7`                                      | Number of days before unused invite codes expire (`1`–`365`)                                                                                       |
| `COOKIE_SECURE`         | `false`                                  | Set `true` behind HTTPS reverse proxy (enables `__Host-` cookies)                                                                                  |
| `CORS_ORIGIN`           | `http://localhost:5173`                  | Trusted frontend origin                                                                                                                            |
| `PUBLIC_URL`            | _(unset)_                                | Optional public base URL (e.g., `https://simple-bookmark-manager.de`). Enables `/sitemap.xml`, `Sitemap:` in `/robots.txt`, canonical/OG & JSON-LD |
| `ALLOW_SEARCH_INDEXING` | `true` if `PUBLIC_URL` set, else `false` | Controls `/robots.txt` (`Allow: /` vs `Disallow: /`) and `<meta name="robots" content="noindex, nofollow">` for private instances                  |
| `SESSION_SECRET`        | auto-generated                           | Optional 32+ char secret (persisted to `<DATA_DIR>/.session-secret` if unset)                                                                      |

## Documentation

- [User Guide](docs/user-guide.md)
- [Local Container Testing (Docker & Podman)](docs/local-container.md)
- [vServer Deployment Guide (Docker + GHCR + HTTPS)](docs/vserver-deployment.md)
- [Architecture](docs/architecture.md)
- [Implementation & Developer Guide](docs/implementation.md)
- [How to Contribute](docs/contributing.md)
- [Agent Handbook](AGENT.md)

## License

Licensed under the [MIT License](LICENSE).
