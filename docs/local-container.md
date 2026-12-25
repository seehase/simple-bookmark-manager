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

The SBM container runs as a non-root user. On macOS with Podman (virtiofs), your host `./data` directory is mounted with your macOS UID/GID (`id -u` / `id -g`), so pass `--user "$(id -u):$(id -g)"`:

```bash
podman run -d \
  --name simple-bookmark-manager \
  --user "$(id -u):$(id -g)" \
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

### Using `podman compose` (Recommended)

`docker-compose.yml` supports `PUID` and `PGID` (defaulting to `1000:1000`). On macOS Podman, pass your host UID/GID so the container can write to `./data`:

```bash
mkdir -p ./data
PUID=$(id -u) PGID=$(id -g) podman compose up -d --build
podman compose logs -f
podman compose down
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
- **`EACCES: permission denied` writing to `/data` (Podman)**: Pass `PUID=$(id -u) PGID=$(id -g)` with `podman compose` or `--user "$(id -u):$(id -g)"` with `podman run` so the container user matches your macOS folder owner.
- **Cannot log in over HTTP**: Keep `COOKIE_SECURE=false` when testing on `http://localhost:8333`. Only set `COOKIE_SECURE=true` behind HTTPS.
- **Invite code on fresh `./data`**: Click **Create Account → Generate Initial Invite Code** to create the first admin account.
