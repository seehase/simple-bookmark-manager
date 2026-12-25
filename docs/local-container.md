# Local Container Testing (Docker & Podman)

This guide covers building and running **SBM (SimpleBookmarkManager)** locally in a container using **Podman on macOS** or **Docker**.

## Prerequisites

- **Podman on macOS**:

  ```bash
  brew install podman podman-compose
  podman machine init
  podman machine start
  ```

- **Docker**: Docker Desktop or Docker Engine with Compose v2 (`docker compose`).

## Option 1: Podman on macOS (Step by Step)

### 1. Start the Podman VM

Check that your Podman machine is running:

```bash
podman machine list
# If not running:
podman machine start
```

### 2. Prepare a Data Directory

Use a fresh `./data` directory to test the clean first-run setup (invite bootstrap), or copy `./data-local` if you want to test with existing local dev data:

```bash
mkdir -p ./data
```

### 3. Build the Image

From the repository root:

```bash
podman build -t sbm:local .
```

### 4. Run the Container

The SBM container runs as non-root user `node` (`uid=1000`, `gid=1000`). On rootless Podman (macOS), pass `--userns=keep-id:uid=1000,gid=1000` so the container can write to the bind-mounted `./data` folder:

```bash
podman run -d \
  --name simple-bookmark-manager \
  --userns=keep-id:uid=1000,gid=1000 \
  -p 8333:3333 \
  -v "$(pwd)/data:/data" \
  -e NODE_ENV=production \
  -e REGISTRATION_MODE=invite \
  -e INVITE_EXPIRY_DAYS=7 \
  -e COOKIE_SECURE=false \
  sbm:local
```

> **Tip:** To test with your existing local dev bookmarks without modifying `./data-local`, copy them first: `cp -R ./data-local ./data`.

### 5. Verify Health & Open SBM

```bash
podman ps
podman logs -f simple-bookmark-manager
curl http://localhost:8333/api/health
```

Open **`http://localhost:8333`** in your browser.

### 6. Stop, Rebuild & Clean Up

```bash
# Stop and remove container (keeps ./data intact)
podman rm -f simple-bookmark-manager

# Rebuild after code changes and start again
podman build -t sbm:local .
```

### Using `podman compose` (Alternative)

Use the included `podman-compose.override.yml` (which sets `userns_mode: 'keep-id:uid=1000,gid=1000'` so the non-root `node` user inside the container can write to `./data`):

```bash
mkdir -p ./data
podman compose -f docker-compose.yml -f podman-compose.override.yml up -d --build
podman compose -f docker-compose.yml -f podman-compose.override.yml logs -f
podman compose -f docker-compose.yml -f podman-compose.override.yml down
```

## Option 2: Docker Compose

```bash
# Build and start in background
docker compose up -d --build

# Check logs & health
docker compose logs -f
curl http://localhost:8333/api/health

# Stop
docker compose down
```

Open **`http://localhost:8333`** in your browser. Data is persisted in `./data:/data`.

## Troubleshooting

- **Port `8333` already in use**: Change the host port mapping (e.g., `-p 8334:3333`) and open `http://localhost:8334`.
- **`EACCES: permission denied` writing to `/data` (Podman)**: Ensure `--userns=keep-id:uid=1000,gid=1000` is passed to `podman run` so UID `1000` (`node`) maps to your macOS user.
- **Cannot log in over HTTP**: Keep `COOKIE_SECURE=false` when testing on `http://localhost:8333`. Only set `COOKIE_SECURE=true` behind HTTPS.
- **Invite code on fresh `./data`**: Click **Create Account → Generate Initial Invite Code** to create the first admin account.
