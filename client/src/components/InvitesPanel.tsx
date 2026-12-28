import type { InviteSummary } from '@sbm/shared';
import { Check, Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authApi } from '../api/client';

export function InvitesPanel() {
  const [invites, setInvites] = useState<InviteSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    authApi
      .listInvites()
      .then((res) => {
        if (!active) return;
        setInvites(res.invites);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load invites');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate() {
    setCreating(true);
    setError(null);
    setCopied(false);
    try {
      const res = await authApi.createInvite();
      setCreatedCode(res.inviteCode);
      setInvites((prev) => [res.invite, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invite');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    try {
      await authApi.revokeInvite(id);
      setInvites((prev) => prev.filter((i) => i.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invite');
    }
  }

  const inviteUrl = createdCode
    ? `${window.location.origin}/?invite=${encodeURIComponent(createdCode)}`
    : '';

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: user can copy directly from the readonly input
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Create single-use invite codes to let others register an account.
        </p>
        <button
          type="button"
          disabled={creating}
          onClick={() => void handleCreate()}
          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {creating ? 'Creating...' : 'Create Invite'}
        </button>
      </div>

      {createdCode && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-3 space-y-2">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            New invite created (shown once — copy and share now):
          </p>
          <div className="flex gap-1.5">
            <input
              type="text"
              readOnly
              aria-label="Generated invite code"
              value={createdCode}
              className="flex-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => void handleCopy(createdCode)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Code'}
            </button>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              readOnly
              aria-label="Shareable invite link"
              value={inviteUrl}
              className="flex-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-mono text-slate-600 dark:text-slate-300"
            />
            <button
              type="button"
              onClick={() => void handleCopy(inviteUrl)}
              className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              Link
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="space-y-1.5 max-h-48 overflow-y-auto">
        {loading ? (
          <p className="text-xs text-slate-400">Loading invites...</p>
        ) : invites.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No invite codes created yet.</p>
        ) : (
          invites.map((inv) => (
            <div
              key={inv.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-mono truncate">{inv.codePreview}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                    inv.status === 'active'
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                      : inv.status === 'used'
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                        : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {inv.status}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-400">
                  {inv.usedBy ? `by ${inv.usedBy}` : `exp ${inv.expiresAt.slice(0, 10)}`}
                </span>
                <button
                  type="button"
                  aria-label={`Revoke invite ${inv.codePreview}`}
                  onClick={() => void handleRevoke(inv.id)}
                  className="p-1 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
