"use client";

import { useState, useTransition } from "react";
import {
  Check,
  Copy,
  Eye,
  MailPlus,
  RotateCcw,
  ShieldBan,
  Trash2,
  Users,
} from "lucide-react";
import {
  deleteInvitedUserAction,
  inviteViewerAction,
  revokeViewerAction,
} from "@/app/actions";

export interface InvitedUserRow {
  id: string;
  email: string;
  name: string | null;
  role: string;
  status: string;
  googleSubPinned: boolean;
  invitedAt: string;
  acceptedAt: string | null;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

const STATUS_BADGE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  invited: "bg-sky-50 text-sky-700 border-sky-200",
  revoked: "bg-rose-50 text-rose-700 border-rose-200",
};

export function SharedAccessCard({ users }: { users: InvitedUserRow[] }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );
  const [copied, setCopied] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const busy = isPending || pendingKey !== null;

  async function handleCopySignInLink() {
    const url = `${window.location.origin}/signin`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage({ type: "error", text: `Copy failed — share this link manually: ${url}` });
    }
  }

  function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setPendingKey("invite");
    startTransition(async () => {
      try {
        await inviteViewerAction({ email, name });
        setMessage({
          type: "success",
          text: `Invited ${email.trim().toLowerCase()} with read-only access. Share the sign-in link below.`,
        });
        setEmail("");
        setName("");
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to invite user.",
        });
      } finally {
        setPendingKey(null);
      }
    });
  }

  function handleRevoke(u: InvitedUserRow) {
    setMessage(null);
    setPendingKey(`revoke:${u.id}`);
    startTransition(async () => {
      try {
        await revokeViewerAction(u.id);
        setMessage({
          type: "success",
          text: `Revoked access for ${u.email}. Their session is blocked immediately.`,
        });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to revoke access.",
        });
      } finally {
        setPendingKey(null);
      }
    });
  }

  function handleReinvite(u: InvitedUserRow) {
    setMessage(null);
    setPendingKey(`reinvite:${u.id}`);
    startTransition(async () => {
      try {
        await inviteViewerAction({ email: u.email, name: u.name ?? "" });
        setMessage({ type: "success", text: `Restored read-only access for ${u.email}.` });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to restore access.",
        });
      } finally {
        setPendingKey(null);
      }
    });
  }

  function handleDelete(u: InvitedUserRow) {
    setMessage(null);
    setPendingKey(`delete:${u.id}`);
    startTransition(async () => {
      try {
        await deleteInvitedUserAction(u.id);
        setMessage({ type: "success", text: `Removed ${u.email} from the invite list.` });
      } catch (err) {
        setMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Failed to remove user.",
        });
      } finally {
        setPendingKey(null);
      }
    });
  }

  const activeCount = users.filter((u) => u.status === "active").length;
  const invitedCount = users.filter((u) => u.status === "invited").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Shared Access — Read-Only Viewers
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Invite trusted Google accounts to browse your training archive in read-only mode.
            Viewers cannot edit data, export CSV/JSON, or see Body Weight and Apple Health metrics.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopySignInLink}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied Sign-In Link
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Sign-In Link
            </>
          )}
        </button>
      </div>

      {message && (
        <div
          className={`rounded-xl border p-3 text-xs font-medium ${
            message.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Invite Form */}
      <form
        onSubmit={handleInvite}
        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Google Email *
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="coach@gmail.com"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Label / Name (Optional)
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Coach Alex"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
          >
            <MailPlus className="h-3.5 w-3.5" />
            {pendingKey === "invite" ? "Inviting..." : "Invite Viewer"}
          </button>
        </div>
      </form>

      {/* Invited Users List */}
      {users.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
          No read-only viewers invited yet. Only your primary owner account can access StrideLog.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-[11px] text-slate-500 tabular-nums">
            {activeCount} active · {invitedCount} pending · {users.length} total
          </div>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
            {users.map((u) => (
              <div
                key={u.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-white"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-slate-900 truncate">
                      {u.name || u.email}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        STATUS_BADGE[u.status] ?? STATUS_BADGE.invited
                      }`}
                    >
                      <Eye className="h-2.5 w-2.5" />
                      {u.status}
                    </span>
                    {u.googleSubPinned && (
                      <span className="rounded bg-slate-100 text-slate-500 px-1.5 py-0.5 text-[10px] font-medium">
                        Google ID pinned
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                    {u.name && <span>{u.email}</span>}
                    <span>Invited {u.invitedAt.slice(0, 10)}</span>
                    {u.lastSeenAt && (
                      <span>Last seen {new Date(u.lastSeenAt).toLocaleDateString()}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {u.status !== "revoked" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRevoke(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldBan className="h-3.5 w-3.5" />
                      {pendingKey === `revoke:${u.id}` ? "Revoking..." : "Revoke"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReinvite(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(u)}
                        aria-label={`Remove ${u.email}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-medium text-slate-500 hover:text-rose-700 hover:border-rose-200 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 leading-relaxed">
        <strong>Google OAuth tip:</strong> To manage invites entirely inside StrideLog without
        editing Google Cloud Console each time, set your Google OAuth Consent Screen to{" "}
        <strong>Production</strong> (StrideLog only requests basic email/profile scopes, so no
        security audit is required). StrideLog still strictly blocks every uninvited account.
      </div>
    </section>
  );
}
