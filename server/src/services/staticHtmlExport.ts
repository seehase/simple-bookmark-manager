import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {
  UUID_REGEX,
  isSafeHttpUrl,
  type Board,
  type IconConfig,
  type WorkspacePayload,
} from '@sbm/shared';
import type { UserStorageService } from '../storage/userStorage.js';
import { buildMonogramSvg } from './faviconCache.js';

export interface StaticHtmlExportOptions {
  boardId: string; // specific board UUID or 'all'
  theme: 'light' | 'dark' | 'system';
  includeQuickLinks: boolean;
  includeSearch: boolean;
  embedIcons: boolean;
  openInNewTab: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toSafeFileSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'board';
}

async function readCachedHostIconDataUri(
  storage: UserStorageService,
  hostname: string,
): Promise<string | null> {
  const domain = hostname.trim().toLowerCase();
  if (!domain) return null;
  const hash = crypto.createHash('sha256').update(domain).digest('hex');
  try {
    const metaPath = storage.resolveInsideRoot('cache', 'favicons', `${hash}.meta.json`);
    const binPath = storage.resolveInsideRoot('cache', 'favicons', `${hash}.bin`);
    const rawMeta = await fs.readFile(metaPath, 'utf-8');
    const meta = JSON.parse(rawMeta) as { status?: string; mime?: string };
    if (meta.status !== 'hit' || !meta.mime) return null;
    const buf = await fs.readFile(binPath);
    if (buf.length === 0 || buf.length > 128 * 1024) return null;
    return `data:${meta.mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function resolveInlineIconHtml(
  storage: UserStorageService,
  userId: string,
  icon: IconConfig | undefined,
  title: string,
  url: string | undefined,
  embedIcons: boolean,
  iconCache: Map<string, string>,
): Promise<string> {
  if (icon?.type === 'emoji' && icon.value.trim()) {
    return `<span class="sbm-ico sbm-emoji" aria-hidden="true">${escapeHtml(icon.value.trim())}</span>`;
  }

  let hostname = '';
  if (url && isSafeHttpUrl(url)) {
    try {
      hostname = new URL(url).hostname.toLowerCase();
    } catch {
      hostname = '';
    }
  }

  if (embedIcons) {
    if (icon?.type === 'upload' && UUID_REGEX.test(icon.value)) {
      const cacheKey = `upload:${icon.value}`;
      let dataUri = iconCache.get(cacheKey);
      if (dataUri === undefined) {
        const stored = await storage.readUserIcon(userId, icon.value);
        dataUri = stored ? `data:${stored.mime};base64,${stored.buffer.toString('base64')}` : '';
        iconCache.set(cacheKey, dataUri);
      }
      if (dataUri) {
        return `<img class="sbm-ico" src="${dataUri}" alt="" width="16" height="16">`;
      }
    }

    if (hostname) {
      const cacheKey = `host:${hostname}`;
      let dataUri = iconCache.get(cacheKey);
      if (dataUri === undefined) {
        dataUri = (await readCachedHostIconDataUri(storage, hostname)) ?? '';
        iconCache.set(cacheKey, dataUri);
      }
      if (dataUri) {
        return `<img class="sbm-ico" src="${dataUri}" alt="" width="16" height="16">`;
      }
    }
  }

  const { svg } = buildMonogramSvg(hostname || title, title);
  const svgUri = `data:image/svg+xml;base64,${svg.toString('base64')}`;
  return `<img class="sbm-ico" src="${svgUri}" alt="" width="16" height="16">`;
}

const FONT_SIZE_PX: Record<'sm' | 'md' | 'lg', string> = {
  sm: '12px',
  md: '14px',
  lg: '16px',
};

export async function generateStaticHtmlExport(
  workspace: WorkspacePayload,
  storage: UserStorageService,
  userId: string,
  options: StaticHtmlExportOptions,
): Promise<{ html: string; filename: string }> {
  const boards: Board[] =
    options.boardId === 'all'
      ? workspace.config.boards
      : workspace.config.boards.filter((b) => b.id === options.boardId);

  const selectedBoards = boards.length > 0 ? boards : workspace.config.boards.slice(0, 1);
  const pageTitle =
    selectedBoards.length === 1 ? `${selectedBoards[0].title} — SBM` : 'Bookmarks — SBM';
  const filename =
    selectedBoards.length === 1
      ? `sbm-${toSafeFileSlug(selectedBoards[0].title)}.html`
      : 'sbm-all-boards.html';

  const linkTarget = options.openInNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
  const iconCache = new Map<string, string>();

  const searchHtml = options.includeSearch
    ? `<div class="sbm-search-wrap"><input id="sbm-filter" class="sbm-search" type="search" placeholder="Filter bookmarks..." aria-label="Filter bookmarks" autocomplete="off"></div>`
    : '';

  // Quick links bar (includes right-aligned filter input when both are enabled)
  let quickLinksHtml = '';
  let searchInQuickLinks = false;
  if (options.includeQuickLinks && workspace.config.quickLinks.length > 0) {
    const qlItems: string[] = [];
    for (const ql of workspace.config.quickLinks) {
      if (!isSafeHttpUrl(ql.url)) continue;
      const ico = await resolveInlineIconHtml(
        storage,
        userId,
        ql.icon,
        ql.title,
        ql.url,
        options.embedIcons,
        iconCache,
      );
      qlItems.push(
        `<a class="sbm-ql-pill" href="${escapeHtml(ql.url)}"${linkTarget} title="${escapeHtml(ql.url)}">${ico}<span>${escapeHtml(ql.title)}</span></a>`,
      );
    }
    if (qlItems.length > 0) {
      searchInQuickLinks = Boolean(searchHtml);
      quickLinksHtml = `<section class="sbm-ql-bar" aria-label="Quick Links"><span class="sbm-ql-label">Quick Links</span><div class="sbm-ql-list">${qlItems.join('')}</div>${searchHtml}</section>`;
    }
  }

  // Board tabs (only when exporting multiple boards)
  const boardTabsHtml =
    selectedBoards.length > 1
      ? `<nav class="sbm-tabs" role="tablist" aria-label="Boards">${selectedBoards
          .map(
            (b, idx) =>
              `<button type="button" class="sbm-tab${idx === 0 ? ' active' : ''}" data-board="${escapeHtml(b.id)}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}">${escapeHtml(b.title)}</button>`,
          )
          .join('')}</nav>`
      : '';

  // Boards grid HTML
  const boardSections: string[] = [];
  for (let bIdx = 0; bIdx < selectedBoards.length; bIdx += 1) {
    const board = selectedBoards[bIdx];
    const colHtmls: string[] = [];
    for (const colListIds of board.columns) {
      const cardHtmls: string[] = [];
      for (const listId of colListIds) {
        const list = workspace.lists[listId];
        if (!list) continue;
        const safeColor = /^#[0-9a-fA-F]{6}$/.test(list.color) ? list.color : '#3b82f6';
        const sortedItems =
          workspace.config.sortMode === 'alpha-asc'
            ? [...list.items].sort((a, b) => a.title.localeCompare(b.title))
            : workspace.config.sortMode === 'alpha-desc'
              ? [...list.items].sort((a, b) => b.title.localeCompare(a.title))
              : list.items;

        const itemHtmls: string[] = [];
        for (const item of sortedItems) {
          if (!isSafeHttpUrl(item.url)) continue;
          const ico = await resolveInlineIconHtml(
            storage,
            userId,
            item.icon,
            item.title,
            item.url,
            options.embedIcons,
            iconCache,
          );
          const tagsHtml =
            item.tags && item.tags.length > 0
              ? `<span class="sbm-tags">${item.tags
                  .slice(0, 3)
                  .map((t) => `<span class="sbm-tag">#${escapeHtml(t)}</span>`)
                  .join('')}</span>`
              : '';
          const tooltip = item.notes ? `${item.url} — ${item.notes}` : item.url;
          const searchBlob = escapeHtml(
            `${item.title} ${item.url} ${item.notes ?? ''} ${(item.tags ?? []).join(' ')}`.toLowerCase(),
          );
          itemHtmls.push(
            `<li class="sbm-item" data-search="${searchBlob}"><a class="sbm-link" href="${escapeHtml(item.url)}"${linkTarget} title="${escapeHtml(tooltip)}">${ico}<span class="sbm-item-title">${escapeHtml(item.title)}</span>${tagsHtml}</a></li>`,
          );
        }

        const listEmoji =
          list.icon?.type === 'emoji' && list.icon.value.trim()
            ? `<span class="sbm-emoji" aria-hidden="true">${escapeHtml(list.icon.value.trim())}</span>`
            : '';

        cardHtmls.push(
          `<section class="sbm-card" data-list-card><header class="sbm-card-hd"><h2 class="sbm-card-title" style="color:${safeColor}">${listEmoji}<span>${escapeHtml(list.title)}</span></h2><span class="sbm-count">${itemHtmls.length}</span></header><ul class="sbm-list">${itemHtmls.join('') || '<li class="sbm-empty">No bookmarks</li>'}</ul></section>`,
        );
      }
      colHtmls.push(`<div class="sbm-col">${cardHtmls.join('')}</div>`);
    }
    const hiddenAttr = bIdx === 0 ? '' : ' hidden';
    boardSections.push(
      `<div class="sbm-board" data-board-panel="${escapeHtml(board.id)}"${hiddenAttr}><div class="sbm-grid" style="--cols:${Math.max(1, Math.min(6, workspace.config.columnCount))}">${colHtmls.join('')}</div></div>`,
    );
  }

  const toolbarSearchHtml = searchInQuickLinks ? '' : searchHtml;

  const themeAttr =
    options.theme === 'dark' ? 'dark' : options.theme === 'light' ? 'light' : 'auto';
  const showBorders = workspace.config.showListBorders;
  const listFontSize = FONT_SIZE_PX[workspace.config.listTitleSize ?? 'md'];
  const itemFontSize = FONT_SIZE_PX[workspace.config.bookmarkTitleSize ?? 'md'];

  const inlineScript =
    options.includeSearch || selectedBoards.length > 1
      ? `<script>(function(){var tabs=document.querySelectorAll('.sbm-tab');var panels=document.querySelectorAll('.sbm-board');tabs.forEach(function(btn){btn.addEventListener('click',function(){var id=btn.getAttribute('data-board');tabs.forEach(function(t){var on=t.getAttribute('data-board')===id;t.classList.toggle('active',on);t.setAttribute('aria-selected',on?'true':'false');});panels.forEach(function(p){p.hidden=p.getAttribute('data-board-panel')!==id;});});});var input=document.getElementById('sbm-filter');if(input){input.addEventListener('input',function(){var q=input.value.trim().toLowerCase();document.querySelectorAll('.sbm-item').forEach(function(li){var txt=li.getAttribute('data-search')||'';li.hidden=q.length>0&&txt.indexOf(q)===-1;});document.querySelectorAll('[data-list-card]').forEach(function(card){var visible=card.querySelectorAll('.sbm-item:not([hidden])').length;card.hidden=q.length>0&&visible===0;});});document.addEventListener('keydown',function(e){if(e.key==='/'&&document.activeElement!==input){e.preventDefault();input.focus();}else if(e.key==='Escape'&&document.activeElement===input){input.value='';input.dispatchEvent(new Event('input'));input.blur();}});}})();</script>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en" data-theme="${themeAttr}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<style>
:root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--hover:#f1f5f9;--accent:#2563eb;--tag-bg:#f1f5f9;--tag-fg:#475569}
html[data-theme="dark"]{--bg:#020617;--card:#0f172a;--border:#1e293b;--text:#f1f5f9;--muted:#94a3b8;--hover:#1e293b;--accent:#60a5fa;--tag-bg:#1e293b;--tag-fg:#94a3b8}
@media (prefers-color-scheme:dark){html[data-theme="auto"]{--bg:#020617;--card:#0f172a;--border:#1e293b;--text:#f1f5f9;--muted:#94a3b8;--hover:#1e293b;--accent:#60a5fa;--tag-bg:#1e293b;--tag-fg:#94a3b8}}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.4}
.sbm-wrap{max-width:1600px;margin:0 auto;padding:16px}
.sbm-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
.sbm-tabs{display:flex;flex-wrap:wrap;gap:6px}
.sbm-tab{border:1px solid var(--border);background:var(--card);color:var(--muted);padding:6px 12px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer}
.sbm-tab.active{color:var(--accent);border-color:var(--accent)}
.sbm-search-wrap{margin-left:auto;min-width:180px;width:260px;max-width:100%;flex-shrink:0}
.sbm-search{width:100%;padding:5px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:12px;outline:none}
.sbm-search:focus{border-color:var(--accent)}
.sbm-ql-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 12px;margin-bottom:16px;border-radius:12px;border:1px solid var(--border);background:var(--card)}
.sbm-ql-label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);white-space:nowrap}
.sbm-ql-list{display:flex;flex-wrap:wrap;gap:6px;flex:1;min-width:0}
.sbm-ql-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid var(--border);background:var(--bg);color:var(--text);text-decoration:none;font-size:12px;font-weight:500;white-space:nowrap}
.sbm-ql-pill:hover{border-color:var(--accent);color:var(--accent)}
.sbm-grid{display:grid;grid-template-columns:repeat(var(--cols,4),minmax(0,1fr));gap:16px;align-items:start}
@media (max-width:1024px){.sbm-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.sbm-grid{grid-template-columns:1fr}}
.sbm-col{display:flex;flex-direction:column;gap:16px;min-width:0}
.sbm-card{border-radius:12px;background:${showBorders ? 'var(--card)' : 'transparent'};border:${showBorders ? '1px solid var(--border)' : 'none'};overflow:hidden}
.sbm-card-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 12px;border-bottom:${showBorders ? '1px solid var(--border)' : 'none'}}
.sbm-card-title{margin:0;display:flex;align-items:center;gap:6px;font-size:${listFontSize};font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbm-count{font-size:11px;color:var(--muted)}
.sbm-list{list-style:none;margin:0;padding:4px 0}
.sbm-item[hidden],.sbm-card[hidden],.sbm-board[hidden]{display:none}
.sbm-link{display:flex;align-items:center;gap:8px;padding:6px 12px;color:var(--text);text-decoration:none;font-size:${itemFontSize}}
.sbm-link:hover{background:var(--hover);color:var(--accent)}
.sbm-item-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.sbm-ico{width:16px;height:16px;border-radius:3px;flex-shrink:0;object-fit:contain}
.sbm-emoji{display:inline-flex;align-items:center;justify-content:center;font-size:14px;line-height:1}
.sbm-tags{display:inline-flex;gap:4px;flex-shrink:0}
.sbm-tag{font-size:10px;padding:1px 5px;border-radius:4px;background:var(--tag-bg);color:var(--tag-fg)}
.sbm-empty{padding:8px 12px;font-size:12px;color:var(--muted);font-style:italic}
.sbm-ft{margin-top:24px;text-align:center;font-size:11px;color:var(--muted)}
</style>
</head>
<body>
<main class="sbm-wrap">
${boardTabsHtml || toolbarSearchHtml ? `<div class="sbm-toolbar">${boardTabsHtml}${toolbarSearchHtml}</div>` : ''}
${quickLinksHtml}
${boardSections.join('\n')}
<footer class="sbm-ft">Exported from Simple Bookmark Manager (SBM) · ${new Date().toISOString().slice(0, 10)}</footer>
</main>
${inlineScript}
</body>
</html>
`;

  return { html, filename };
}
