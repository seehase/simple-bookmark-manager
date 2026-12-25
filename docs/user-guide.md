# SBM User Guide

## How to Run

- **Locally (no Docker)**:

  ```bash
  cp .env.local.example .env.local && npm install && npm run dev
  ```

  Then open `http://localhost:5173` (backend listens on `http://127.0.0.1:3333`).

- **Docker Compose / Podman**:

  ```bash
  docker compose up -d --build
  ```

  Then open `http://localhost:8333` (all user data is persisted in `./data`). For step-by-step **Podman on macOS** and Docker testing instructions, see [Local Container Testing](local-container.md).

## Getting Started

1. Open SBM in your browser (`http://localhost:8333` with Docker Compose, or `http://localhost:5173` in local dev).
2. By default, SBM runs in **Invite mode** (`REGISTRATION_MODE=invite`) to prevent unauthorized signups:
   - On a fresh, empty `/data` directory, click **Generate Initial Invite Code** on the **Create Account** tab to issue your one-time bootstrap invite code.
   - Choose a username and a strong password (12+ characters recommended), and click **Create Account**.
3. The first registered account is assigned the `admin` role and receives a starter board with sample lists and quick links.
4. To invite other users later, open **User Menu → Invite Users**, click **Create Invite**, and share the generated code or link (expires after `INVITE_EXPIRY_DAYS`, default 7 days).

## Boards, Lists & Bookmarks

- **Boards**: Use the tabs in the top bar to switch between boards, drag tabs left/right to reorder them, click `+` to create a new board (e.g., *Work*, *Homelab*), or use the pencil/trash icons on the active tab to rename or delete a board (deleting prompts for confirmation and moves the board to Trash).
- **Lists**: Click **New List** to create a list with a custom accent color and optional icon. Use the `⇄` icon in any list header to **Move or Copy** a list to another board tab and column, click the chevron to collapse/expand, or click the external-link icon to open all links at once.
- **Bookmarks**: Hover over a list header and click `+` to add a bookmark. Paste a URL and click **Fetch Title** to automatically fill the page title, or choose **Auto**, **Emoji**, **Lucide**, **Icon URL** (per-user override), or **Upload** (private per-user image up to 512 KB).
- **Quick Links**: Pin your most-used sites in the top **Quick Links** bar. Hover over any quick link to edit or remove it, or drag pills left/right to reorder them.
- **Trash & Undo**:
  - Deleting a bookmark, list, or quick link shows a 5-second **Undo** toast in the bottom-right corner.
  - All deleted **bookmarks, lists, and boards** are also archived in your private **Trash**, accessible from the **Trash icon** in the top bar (with a live item count badge).
  - Open the **Trash Drawer** to filter by category (`All`, `Bookmarks`, `Lists`, `Boards`), click **Restore**, **Delete permanently**, or **Empty Trash** — or **drag a deleted bookmark directly onto any list** / **drag a deleted list directly into any column** to restore it in place.

## Drag & Drop

- **Board tabs**: Drag any board tab left or right in the top bar to change tab order.
- **Within a list**: Hover a bookmark and drag its left grip handle up or down.
- **Between lists**: Drag any bookmark onto another list (including an empty list).
- **Rearranging lists**: Drag a list by its header grip handle to reorder it within a column or move it into another column (including empty columns).
- **Quick Links**: Drag quick-link pills horizontally to reorder them.
- **Restore from Trash**: Open the Trash Drawer and drag bookmarks onto any list or lists into any column.

## Search & Keyboard Shortcuts

- Press `/` anywhere outside an input field to focus the search bar.
- Type to filter bookmarks and lists instantly.
- Press `↓` / `↑` to highlight a matching bookmark and `Enter` to open it.
- Press `Enter` with no bookmark highlighted to search your configured web search engine (DuckDuckGo, Google, Kagi, or Startpage).
- Press `Esc` to close an open modal or clear the search query.

## Multi-Device Sync

Sign in with the same username and password from any desktop, tablet, or phone. Whenever you return to an open SBM tab, it automatically checks for updates (`ETag` / `304 Not Modified`) and refreshes if changes were made on another device.

## Settings, Bookmarklet & Import/Export

Click the gear icon in the top bar to:

- Switch between **System**, **Light**, and **Dark** themes.
- Configure the desktop **Column Count** (1–6 columns).
- Choose your default **Web Search Engine** and whether links open in a new tab.
- **Export** your bookmarks as JSON backup or standard Netscape HTML, or **Import** `.json` / `.html` files from Chrome, Firefox, or Safari.
- Copy the **One-Click Bookmarklet** URL into your browser's bookmark bar to save any webpage to SBM in one click.
- View the running **Frontend** and **Backend** versions.
