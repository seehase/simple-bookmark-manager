import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Trash2, UserX, Users, X } from 'lucide-react';
import type { UserPublic } from '@sbm/shared';
import { ApiError, adminApi } from '../api/client';

export function AdminUsersModal({
  currentUserId,
  onClose,
}: {
  currentUserId: string;
  onClose: () => void;
}) {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [dormantDays, setDormantDays] = useState(90);
  const [confirmPrune, setConfirmPrune] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .listUsers()
      .then((res) => {
        if (active) setUsers(res.users);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Failed to load users');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleToggleBlock(u: UserPublic) {
    setBusyId(u.id);
    setError(null);
    setStatusMsg(null);
    try {
      const { user: updated } = await adminApi.setUserBlocked(u.id, !u.blocked);
      setUsers((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setStatusMsg(updated.blocked ? `Blocked "${u.username}".` : `Unblocked "${u.username}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update user');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(u: UserPublic) {
    setBusyId(u.id);
    setError(null);
    setStatusMsg(null);
    try {
      await adminApi.deleteUser(u.id);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      setConfirmDeleteId(null);
      setStatusMsg(`Deleted user "${u.username}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete user');
    } finally {
      setBusyId(null);
    }
  }

  async function handlePruneDormant() {
    const days = Math.max(1, Math.min(3650, Math.floor(dormantDays || 90)));
    setBusyId('prune');
    setError(null);
    setStatusMsg(null);
    try {
      const res = await adminApi.pruneDormantUsers(days);
      setConfirmPrune(false);
      if (res.removedCount > 0) {
        const refreshed = await adminApi.listUsers();
        setUsers(refreshed.users);
        setStatusMsg(
          `Removed ${res.removedCount} dormant user${res.removedCount === 1 ? '' : 's'} inactive for ${days}+ days.`,
        );
      } else {
        setStatusMsg(`No dormant users found inactive for ${days}+ days.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove dormant users');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Users"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-semibold">Manage Users ({users.length})</h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          {statusMsg && (
            <p className="rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 px-3 py-2 text-xs text-blue-700 dark:text-blue-300">
              {statusMsg}
            </p>
          )}

          {loading ? (
            <p className="text-xs text-slate-500 py-6 text-center">Loading users...</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto -mx-1 px-1">
              {users.map((u) => {
                const isSelf = u.id === currentUserId;
                const isProtected = isSelf || u.role === 'admin';
                const lastActive = u.lastActiveAt ?? u.createdAt;
                return (
                  <li
                    key={u.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                          {u.username}
                        </span>
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                            u.role === 'admin'
                              ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {u.role}
                        </span>
                        {u.blocked && (
                          <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300">
                            Blocked
                          </span>
                        )}
                        {isSelf && <span className="text-[11px] text-slate-400">(you)</span>}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Last activity: {new Date(lastActive).toLocaleString()} · Joined{' '}
                        {new Date(u.createdAt).toLocaleDateString()}
                      </p>
                    </div>

                    {!isProtected && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleToggleBlock(u)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50 ${
                            u.blocked
                              ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                          }`}
                        >
                          {u.blocked ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Unblock
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              Block
                            </>
                          )}
                        </button>

                        {confirmDeleteId === u.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => void handleDelete(u)}
                              className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 text-xs font-medium cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId !== null}
                            aria-label={`Delete user ${u.username}`}
                            onClick={() => setConfirmDeleteId(u.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* Remove Dormant Users */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <UserX className="w-3.5 h-3.5 text-red-500" />
              Remove Dormant Users
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Permanently remove non-admin users who have not used SBM for the specified number of
              days.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="dormant-days-input"
                className="text-xs text-slate-600 dark:text-slate-300"
              >
                Inactive for at least
              </label>
              <input
                id="dormant-days-input"
                type="number"
                min={1}
                max={3650}
                value={dormantDays}
                onChange={(e) => {
                  setDormantDays(Number(e.target.value));
                  setConfirmPrune(false);
                }}
                className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300">days</span>

              {confirmPrune ? (
                <div className="inline-flex items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handlePruneDormant()}
                    className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Confirm Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPrune(false)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => setConfirmPrune(true)}
                  className="ml-auto rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Remove Dormant Users
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-4 py-1.5 text-sm font-medium cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
