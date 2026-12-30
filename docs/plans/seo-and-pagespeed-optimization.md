# SEO, Accessibility, Best Practices & PageSpeed Optimization Plan

## 1. Baseline Audit Summary (`https://simple-bookmark-manager.de/`)

Captured from Google PageSpeed Insights (Lighthouse 13.9.0, Desktop & Mobile):

| Category           | Desktop | Mobile |            Target             |
| :----------------- | :-----: | :----: | :---------------------------: |
| **Performance**    |   100   |  100   | 100 (improved LCP/CLS/bundle) |
| **Accessibility**  |   97    |   97   |            **100**            |
| **Best Practices** |   92    |   92   |            **100**            |
| **SEO**            |   83    |   83   |            **100**            |

### Specific Issues Reported

1. **SEO (83 → 100)**
   - **Missing `<meta name="description">`** in `client/index.html`.
   - **`robots.txt is not valid` (16 errors)**: `GET /robots.txt` currently falls through to Express's SPA catch-all (`app.get('/{*path}')`) and returns `index.html` (`text/html`). Same issue affects `/sitemap.xml` (and optional `/llms.txt`).
   - **Empty initial HTML + auth-blocking spinner**: `App.tsx` renders only `Loading SBM...` until `/api/auth/me` responds, adding ~570–670 ms LCP render delay and delaying first-wave content rendering for crawlers.
   - **Missing canonical URL, Open Graph, Twitter Card, and JSON-LD structured data**.
2. **Accessibility (97 → 100)**
   - **Insufficient color contrast** on two elements in light mode:
     - `client/src/components/AuthView.tsx`: version footer `<p>` (`simple-bookmark-manager (SBM) v...`) uses `text-slate-400` on white background.
     - `client/src/components/LandingPage.tsx`: preview window title `<span class="ml-2 text-[11px] font-mono text-slate-400">` (`sbm — Simple Bookmark Manager`) uses `text-slate-400` on `bg-slate-100`.
3. **Best Practices (92 → 100)**
   - **401 console error on anonymous page loads**: `App.tsx` calls `GET /api/auth/me`, which returns `401 Unauthorized` for logged-out visitors, logging a Chrome console error on every public visit.
   - **Chrome DevTools Issues panel (`Content security policy`)**: Verify the exact CSP violation on the live site / local build and resolve cleanly without weakening security.
4. **Performance Diagnostics (keep 100 & eliminate CLS / bloat)**
   - **Desktop CLS (`0.011`)**: `<img src="/example.png">` in `LandingPage.tsx` lacks explicit `width="1414"` and `height="781"` attributes.
   - **Oversized image (`/example.png`, 218 KiB)**: Lighthouse estimates 114 KiB (Desktop) / 182 KiB (Mobile) savings via WebP/responsive sizing.
   - **Unused JavaScript (`~98 KiB` savings on landing page)**: `WorkspaceView`, `DemoWorkspace`, `HelpDocsModal`, and `LegalModal` (plus `@dnd-kit`) are statically imported in the initial bundle.
   - **Static asset caching**: Set `Cache-Control: public, max-age=31536000, immutable` for hashed `/assets/*` files in `server/src/app.ts`.

---

## 2. Core Design Principle: 100% Host-Agnostic Repository

The repository must **never** hardcode `https://simple-bookmark-manager.de` or any specific deployment domain. All host-specific SEO outputs are driven at runtime via optional environment variables in the deployer's private `docker-compose.yml` (completely outside Git).

### New Optional Environment Variables (`server/src/config.ts`)

- `PUBLIC_URL` _(optional, default: `""`)_: Public base URL of the deployment, e.g. `https://simple-bookmark-manager.de` (validated as `http:`/`https:`, trailing slash stripped).
- `ALLOW_SEARCH_INDEXING` _(optional boolean, default: `true` when `PUBLIC_URL` is set, or `false` when unset — or default `true` and let private instances set `false`)_:
  - Recommended default: **`true` if `PUBLIC_URL` is set, `false` if unset** (or configurable explicitly via `ALLOW_SEARCH_INDEXING=true|false`).
  - When `false`: serves `Disallow: /` in `/robots.txt`, returns `404` for `/sitemap.xml`, and injects `<meta name="robots" content="noindex, nofollow">` into `index.html` — ideal for private LAN/homelab self-hosters!
  - When `true`: serves `Allow: /` + `Disallow: /api/` in `/robots.txt` (with `Sitemap: ${PUBLIC_URL}/sitemap.xml` when `PUBLIC_URL` is set), serves valid XML at `/sitemap.xml`, and injects canonical/OG/JSON-LD tags into `index.html`.

---

## 3. Implementation Steps

### Phase 1 — Host-Agnostic Backend SEO Endpoints & HTML Metadata Injection

1. **`server/src/config.ts`**:
   - Add `publicUrl: string` (parsed from `PUBLIC_URL`, trimmed, trailing `/` removed, validated via `isSafeHttpUrl` so invalid/unsafe values are ignored) and `allowSearchIndexing: boolean` (parsed from `ALLOW_SEARCH_INDEXING`, defaulting to `Boolean(publicUrl)` or `true`—confirm preference).
2. **`server/src/app.ts`**:
   - Register explicit routes **before** the SPA catch-all `app.get('/{*path}')`:
     - **`GET /robots.txt`** (`Content-Type: text/plain; charset=utf-8`, `Cache-Control: public, max-age=3600`):
       - If indexing allowed:

         ```text
         User-agent: *
         Allow: /
         Disallow: /api/
         Sitemap: <PUBLIC_URL>/sitemap.xml   # included only when PUBLIC_URL is set
         ```
       - If indexing disabled:

         ```text
         User-agent: *
         Disallow: /
         ```

     - **`GET /sitemap.xml`** (`Content-Type: application/xml; charset=utf-8`, `Cache-Control: public, max-age=3600`):
       - When `PUBLIC_URL` is set and indexing is allowed, return a valid XML sitemap containing `${PUBLIC_URL}/`.
       - Otherwise return `404`.
     - **Unknown `.well-known/*` or non-HTML dotfiles**: Return `404` instead of falling through to `index.html` so automated scanners/agents don't receive malformed HTML when probing JSON endpoints.
   - **Runtime `index.html` head injection**:
     - Read `client/dist/index.html` once at startup (cached in memory).
     - Inject host-specific tags into `<head>` based on `config.publicUrl` and `config.allowSearchIndexing`:
       - When `publicUrl` is set & indexing allowed:
         - `<link rel="canonical" href="${publicUrl}/" />`
         - `<meta property="og:url" content="${publicUrl}/" />`
         - `<meta property="og:image" content="${publicUrl}/example.png" />`
         - `<meta name="twitter:image" content="${publicUrl}/example.png" />`
         - JSON-LD `WebApplication` structured data (`<script type="application/ld+json">`) — verify CSP compatibility (note: `application/ld+json` is non-executable data, so it does not violate `script-src 'self'`).
       - When indexing is disabled:
         - `<meta name="robots" content="noindex, nofollow" />`
   - **Immutable caching for hashed assets**:
     - In `express.static(config.clientDistDir, ...)`, set `Cache-Control: public, max-age=31536000, immutable` for files inside `assets/` and `no-cache` for `index.html`.

### Phase 2 — Static Generic Metadata (`client/index.html`)

- Add generic, host-independent SEO and social tags to `client/index.html`:
  - `<meta name="description" content="Self-hosted visual bookmark manager with multi-board drag-and-drop, instant cross-board search, browser import/export, and offline HTML start page." />`
  - `<meta property="og:type" content="website" />`
  - `<meta property="og:site_name" content="Simple Bookmark Manager (SBM)" />`
  - `<meta property="og:title" content="SBM — Simple Bookmark Manager" />`
  - `<meta property="og:description" content="..." />`
  - `<meta name="twitter:card" content="summary_large_image" />`
  - `<meta name="twitter:title" content="SBM — Simple Bookmark Manager" />`
  - `<meta name="twitter:description" content="..." />`

### Phase 3 — Eliminate 401 Console Error & CSP Issue (Best Practices 92 → 100)

1. **Clean anonymous session check (no `401` on landing page)**:
   - Add `GET /api/auth/session` (or update client bootstrap) that returns `200 OK` with `{ authenticated: false, user: null }` when unauthenticated, and `{ authenticated: true, user, features }` when authenticated—keeping `GET /api/auth/me` returning `401` for backwards compatibility with existing API contracts and tests.
   - Update `client/src/App.tsx` to call `/api/auth/session` on startup so anonymous visits produce **zero** `401` console errors.
2. **CSP DevTools Issue**:
   - Inspect the exact CSP violation reported on `https://simple-bookmark-manager.de/` (e.g. inline style attribute or reverse-proxy header conflict) and fix it cleanly while keeping Helmet CSP strict.

### Phase 4 — Accessibility Contrast Fixes (97 → 100)

1. **`client/src/components/AuthView.tsx`**:
   - Change footer text color from `text-slate-400 dark:text-slate-500` to `text-slate-600 dark:text-slate-400` (WCAG AA compliant ≥ 4.5:1 in both light and dark modes).
2. **`client/src/components/LandingPage.tsx`**:
   - Change preview chrome caption (`sbm — Simple Bookmark Manager`) from `text-slate-400` to `text-slate-600 dark:text-slate-400`.

### Phase 5 — Performance & Bundle Optimizations (CLS → 0, Faster Mobile LCP)

1. **Fix image CLS & optimize preview image**:
   - Add `width={1414} height={781}` and `decoding="async"` to the preview `<img>` in `LandingPage.tsx`.
   - Generate a compressed `client/public/example.webp` (plus responsive widths if helpful) and use `<picture><source srcSet="/example.webp" type="image/webp" /><img src="/example.png" ... /></picture>`.
2. **Code-split heavy authenticated/modal chunks**:
   - Lazy-load `WorkspaceView` in `client/src/App.tsx` via `React.lazy()` + `<Suspense>`.
   - Lazy-load `DemoWorkspace`, `HelpDocsModal`, and `LegalModal` in `client/src/components/LandingPage.tsx`.
   - This keeps `@dnd-kit` and workspace code out of the initial landing page bundle (~98 KiB reduction).
3. **Avoid blocking LandingPage render on `/api/auth/session`** _(optional enhancement)_:
   - Keep a minimal non-jarring bootstrap or pre-render/static fallback inside `<div id="root">` so crawlers that do minimal JS rendering still see the core heading & description.

### Phase 6 — Deployment & External SEO Checklist (Outside the Repo)

1. **vServer `docker-compose.yml` (`/opt/sbm/docker-compose.yml`)**:
   - Add:

     ```yaml
     - PUBLIC_URL=https://simple-bookmark-manager.de
     - ALLOW_SEARCH_INDEXING=true
     ```
   - Update `docs/vserver-deployment.md` with an example of these optional env vars (using generic `https://bookmarks.yourdomain.com`).
2. **Reverse Proxy (Caddy/Nginx)**:
   - Optional: enable `preload` in `Strict-Transport-Security` header (`max-age=31536000; includeSubDomains; preload`) if you want to clear the unscored HSTS notice.
   - Ensure no `X-Robots-Tag: noindex` header is set.
3. **Google Search Console & Backlinks**:
   - Verify domain `simple-bookmark-manager.de` via DNS TXT record in Google Search Console.
   - Submit `https://simple-bookmark-manager.de/sitemap.xml` under **Indexing → Sitemaps**.
   - Run **URL Inspection → Test Live URL → Request Indexing** on `https://simple-bookmark-manager.de/`.
   - Add `https://simple-bookmark-manager.de/` to the GitHub repository **About → Website** field.

---

## 4. Verification Plan

- **Unit & Integration Tests** (`vitest`):
  - Test `GET /robots.txt` and `GET /sitemap.xml` with `PUBLIC_URL` set/unset and `ALLOW_SEARCH_INDEXING=true/false`.
  - Test runtime `index.html` canonical/OG/noindex injection.
  - Test `GET /api/auth/session` returns `200` with `user: null` when logged out and user object when logged in.
- **Quality Gates**:
  - `npm run lint`, `npm run typecheck`, `npm run test:coverage` (≥ 80%), `npm run build`.
- **Post-Deployment Check**:
  - Re-run PageSpeed Insights on Desktop & Mobile and verify **100 / 100 / 100 / 100**.
