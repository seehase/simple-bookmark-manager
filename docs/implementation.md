# SBM Implementation & Developer Guide

## Local Development Without Docker

1. Ensure **Node.js 22+** and **npm 10+** are installed.
2. Copy the local environment template:

   ```bash
   cp .env.local.example .env.local
   ```

3. Install workspace dependencies and start both servers:

   ```bash
   npm install
   npm run dev
   ```

- Backend listens on `127.0.0.1:3333` (reloaded via `tsx watch`) and automatically loads `.env.local`.
- Frontend runs Vite on `127.0.0.1:5173` and proxies `/api/*` to `http://127.0.0.1:3333`, keeping cookies and CSRF on a single origin.

### IDE Run Configurations

- **VS Code & Antigravity**: Use the Run & Debug panel (`.vscode/launch.json`) with **Full Stack (Backend + Frontend)**, **Backend (Dev)**, **Frontend (Vite Dev)**, or **Run Tests** — all pre-wired to `${workspaceFolder}/.env.local`.
- **IntelliJ IDEA / WebStorm**: Use the shared run configurations in `.run/` (**Full Stack (Dev)**, **Backend (Dev)**, **Frontend (Dev)**, **Tests**).

## Linting, Testing & Coverage

SBM enforces code linting (ESLint + Prettier), Markdown linting (`markdownlint-cli2`), TypeScript strict type-checking, and **≥ 80% test coverage** across `lines`, `statements`, `functions`, and `branches`:

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

All tests run locally without Docker, using isolated temporary directories and binding to `127.0.0.1`.

## Semantic Versioning & Releases

- Versions are kept synchronized across `package.json`, `shared/package.json`, `server/package.json`, and `client/package.json`.
- **Local bump** (without auto-committing):

  ```bash
  npm run version:patch   # 0.1.0 -> 0.1.1
  npm run version:minor   # 0.1.0 -> 0.2.0
  npm run version:major   # 0.1.0 -> 1.0.0
  ```

- **GitHub Releases**: Merging Conventional Commits (`fix:`, `feat:`, `feat!:`) to `main` triggers `.github/workflows/release.yml` (`release-please`), which opens/updates a release PR, bumps all workspace versions, updates `CHANGELOG.md`, tags the release, and publishes the Docker image to GHCR.

## Docker Build & Verification

```bash
npm run build:docker
docker compose up -d --build
```

The multi-stage `Dockerfile` compiles `shared`, `server`, and `client`, then copies production artifacts into a minimal `node:22-alpine` image running as the non-root `node` user on port `3333` (mapped to `8333` in `docker-compose.yml`).
