# vServer Deployment Guide (Docker + GHCR + HTTPS)

This guide explains how to deploy **SBM (SimpleBookmarkManager)** on a Linux vServer using pre-built multi-architecture (`linux/amd64` and `linux/arm64`) images from **GitHub Container Registry (`ghcr.io`)**.

## 1. Publish the Container Image

Images are published automatically to `ghcr.io/<owner>/simple-bookmark-manager` by `.github/workflows/release.yml`:

- **Automatic**: Merge changes into `main` and merge the generated `release-please` PR to publish both `:latest` and the SemVer tag (e.g., `:v0.2.0`).
- **Manual**: Go to **GitHub → Actions → Release → Run workflow** to publish `:latest` (and an optional custom tag) on demand.

If your repository is **private**, create a GitHub Personal Access Token (classic) with `read:packages` scope and sign in once on your vServer:

```bash
echo "<YOUR_GITHUB_PAT>" | docker login ghcr.io -u <YOUR_GITHUB_USERNAME> --password-stdin
```

If your package is **public**, no login is required.

## 2. Configure the vServer (`/opt/sbm`)

Connect via SSH and create the deployment folder and data directory:

```bash
sudo mkdir -p /opt/sbm/data
sudo chown -R 1000:1000 /opt/sbm/data
cd /opt/sbm
```

Create `/opt/sbm/docker-compose.yml`:

```yaml
services:
  sbm:
    image: ghcr.io/seehase/simple-bookmark-manager:latest
    container_name: simple-bookmark-manager
    restart: unless-stopped
    ports:
      - "127.0.0.1:8333:3333"
    environment:
      - NODE_ENV=production
      - PORT=3333
      - DATA_DIR=/data
      - REGISTRATION_MODE=invite
      - INVITE_EXPIRY_DAYS=7
      - COOKIE_SECURE=true
      - CORS_ORIGIN=https://simple-bookmark-manager.de
      - PUBLIC_URL=https://simple-bookmark-manager.de
      - ALLOW_SEARCH_INDEXING=true
    volumes:
      - ./data:/data
```

> **Security notes**:
>
> - Binding `127.0.0.1:8333:3333` keeps SBM private on localhost so all external traffic goes through your HTTPS reverse proxy.
> - `COOKIE_SECURE=true` enforces HTTPS-only `__Host-` session cookies.
> - `REGISTRATION_MODE=invite` blocks open bot signups on the public internet.

Start SBM:

```bash
docker compose pull
docker compose up -d
docker compose logs -f
```

Verify locally on the vServer:

```bash
curl http://127.0.0.1:8333/api/health
```

## 3. Configure HTTPS Reverse Proxy

Point your DNS `A`/`AAAA` record (e.g., `bookmarks.yourdomain.com`) to your vServer IP, then configure your reverse proxy:

### Option A: Caddy (Automatic Let's Encrypt TLS)

```caddyfile
bookmarks.yourdomain.com {
    reverse_proxy 127.0.0.1:8333
}
```

### Option B: Nginx (with Certbot / Let's Encrypt)

```nginx
server {
    listen 443 ssl http2;
    server_name bookmarks.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/bookmarks.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bookmarks.yourdomain.com/privkey.pem;

    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:8333;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 4. First Login (Invite Bootstrap)

1. Open `https://bookmarks.yourdomain.com`.
2. Switch to **Create Account** and click **Generate Initial Invite Code** (available only while `/data` has zero users).
3. Create your admin account. To add other users later, go to **User Menu → Invite Users**.

## 5. Updates, Rollbacks & Backups

- **Update to latest**:

  ```bash
  cd /opt/sbm && docker compose pull && docker compose up -d
  ```

- **Rollback to a specific version**: Change the `image:` tag in `docker-compose.yml` from `:latest` to a release tag (e.g., `:v0.1.0`) and run `docker compose up -d`.
- **Backups**: All accounts, boards, lists, invites, and uploaded user icons live in `/opt/sbm/data`. Back up that folder (excluding `/opt/sbm/data/cache` if you want smaller archives):

  ```bash
  tar --exclude='cache' -czf sbm-backup-$(date +%F).tar.gz -C /opt/sbm data
  ```

## 6. Optional Legal Pages (Impressum & Privacy / Datenschutz)

If you run SBM publicly, you can expose an **Impressum** and/or **Privacy / Datenschutz** modal in the footer without putting personal contact details into Git. Simply create Markdown files inside `/opt/sbm/data/legal/`:

```bash
mkdir -p /opt/sbm/data/legal
nano /opt/sbm/data/legal/impressum.md
nano /opt/sbm/data/legal/privacy.md
```

- When `/data/legal/impressum.md` or `/data/legal/privacy.md` exists and is non-empty, SBM automatically shows the matching link in both the Landing Page and Workspace footers (no container restart required).
- When those files are absent, the links stay hidden.

## 7. Search Engine Indexing & SEO (Optional)

SBM keeps its Docker image completely host-agnostic and generates all SEO endpoints dynamically from two optional environment variables:

| Variable                | Example                              | Behavior                                                                                                                                                                                                                                                                             |
| :---------------------- | :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`            | `https://simple-bookmark-manager.de` | Base public URL of your instance (trailing slash optional). Enables `/sitemap.xml`, appends `Sitemap:` to `/robots.txt`, and injects `<link rel="canonical">`, Open Graph (`og:url`, `og:image`), Twitter image, and JSON-LD `WebApplication` metadata into `index.html` at runtime. |
| `ALLOW_SEARCH_INDEXING` | `true` / `false`                     | Defaults to `true` when `PUBLIC_URL` is set, and `false` otherwise. When `false`, `/robots.txt` returns `Disallow: /`, `/sitemap.xml` returns `404`, and `index.html` includes `<meta name="robots" content="noindex, nofollow">`—ideal for private/homelab instances.               |

### Public Instance Example (`https://simple-bookmark-manager.de`)

Set both variables in `/opt/sbm/docker-compose.yml`:

```yaml
environment:
  - CORS_ORIGIN=https://simple-bookmark-manager.de
  - PUBLIC_URL=https://simple-bookmark-manager.de
  - ALLOW_SEARCH_INDEXING=true
```

After restarting the container (`docker compose up -d`), verify the generated SEO endpoints:

```bash
curl -i https://simple-bookmark-manager.de/robots.txt
curl -i https://simple-bookmark-manager.de/sitemap.xml
curl -i https://simple-bookmark-manager.de/llms.txt
```

You can then verify the domain in **Google Search Console** (DNS TXT record) and submit `https://simple-bookmark-manager.de/sitemap.xml`.

### Private / Homelab Instance

Leave `PUBLIC_URL` unset (or set `ALLOW_SEARCH_INDEXING=false`). SBM will serve `Disallow: /` in `/robots.txt` and inject `noindex, nofollow` so search engines do not index your private bookmark server.
