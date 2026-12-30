import { isSafeHttpUrl } from '@sbm/shared/constants';
import { BookOpen, ExternalLink, FileText, X } from 'lucide-react';
import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { type DocPageSummary, docsApi } from '../api/client';
import { useI18n } from '../i18n';

function renderInlineMarkdown(
  text: string,
  onSelectDoc: (slug: string) => void,
  keyPrefix: string,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let partIdx = 0;

  for (const match of text.matchAll(tokenRegex)) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[12px] font-mono text-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        const cleanHref = href.trim();
        const withoutAnchor = cleanHref.replace(/#.*$/, '');
        if (withoutAnchor.endsWith('.md')) {
          const slug = withoutAnchor
            .replace(/^\.\//, '')
            .replace(/^docs\//, '')
            .replace(/\.md$/, '')
            .toLowerCase();
          nodes.push(
            <button
              key={key}
              type="button"
              onClick={() => onSelectDoc(slug)}
              className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
            >
              {label}
            </button>,
          );
        } else if (isSafeHttpUrl(cleanHref)) {
          nodes.push(
            <a
              key={key}
              href={cleanHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline"
            >
              {label}
              <ExternalLink className="w-3 h-3 inline" />
            </a>,
          );
        } else {
          nodes.push(label);
        }
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function SafeMarkdownView({
  content,
  onSelectDoc,
}: {
  content: string;
  onSelectDoc: (slug: string) => void;
}) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="rounded-xl bg-slate-900 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'text-lg font-bold text-slate-900 dark:text-white pt-1'
          : level === 2
            ? 'text-base font-semibold text-slate-900 dark:text-white pt-3 border-b border-slate-100 dark:border-slate-800 pb-1'
            : 'text-sm font-semibold text-slate-800 dark:text-slate-100 pt-2';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineMarkdown(text, onSelectDoc, `h-${i}`)}
        </div>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="border-l-2 border-blue-500 pl-3 py-1 text-xs text-slate-600 dark:text-slate-300 bg-blue-50/40 dark:bg-blue-950/20 rounded-r-lg space-y-1"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx}>{renderInlineMarkdown(ql, onSelectDoc, `q-${i}-${idx}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Table
    if (
      line.trim().startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(
          lines[i]
            .trim()
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim()),
        );
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-left">
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    className="py-1.5 pr-3 font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {renderInlineMarkdown(h, onSelectDoc, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="py-1.5 pr-3 text-slate-600 dark:text-slate-300">
                      {renderInlineMarkdown(cell, onSelectDoc, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Bullet or numbered list
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const isOrdered = /^\s*\d+\.\s+/.test(line);
      const listItems: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''));
        i += 1;
      }
      const ListTag = isOrdered ? 'ol' : 'ul';
      blocks.push(
        <ListTag
          key={`list-${i}`}
          className={`${isOrdered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed`}
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item, onSelectDoc, `li-${i}-${idx}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }

    // Regular paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^\s*([-*]|\d+\.)\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        {renderInlineMarkdown(paraLines.join(' '), onSelectDoc, `p-${i}`)}
      </p>,
    );
  }

  return (
    <div className="space-y-3">
      {blocks.map((b, idx) => (
        <Fragment key={idx}>{b}</Fragment>
      ))}
    </div>
  );
}

export function HelpDocsModal({
  initialSlug = 'user-guide',
  onClose,
}: {
  initialSlug?: string;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  const [pages, setPages] = useState<DocPageSummary[]>([]);
  const [activeSlug, setActiveSlug] = useState(initialSlug);
  const [content, setContent] = useState('');
  const requestKey = `${activeSlug}:${locale}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let active = true;
    docsApi
      .list(locale)
      .then((res) => {
        if (active) setPages(res.pages);
      })
      .catch(() => {
        // fallback handled below
      });
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    let active = true;
    docsApi
      .get(activeSlug, locale)
      .then((res) => {
        if (!active) return;
        setContent(res.content);
        setError(null);
      })
      .catch(() => {
        if (active) setError(t('help.error'));
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });
    return () => {
      active = false;
    };
  }, [activeSlug, locale, requestKey, t]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Help and Documentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl h-[82vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">{t('help.title')}</h2>
          </div>
          <button
            type="button"
            aria-label="Close Help"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          {/* Doc Sub-Pages Sidebar */}
          <nav
            aria-label="Documentation pages"
            className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5 flex sm:flex-col gap-1 overflow-x-auto"
          >
            {pages.map((p) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => setActiveSlug(p.slug)}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                  activeSlug === p.slug
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{p.title}</span>
              </button>
            ))}
          </nav>

          {/* Rendered Markdown Content */}
          <div className="flex-1 overflow-y-auto p-5">
            {loading ? (
              <p className="text-xs text-slate-500 py-8 text-center">{t('help.loading')}</p>
            ) : error ? (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {error}
              </p>
            ) : (
              <SafeMarkdownView content={content} onSelectDoc={setActiveSlug} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
