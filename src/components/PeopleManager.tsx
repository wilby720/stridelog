"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  GitMerge,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  Check,
} from "lucide-react";
import {
  deletePersonAction,
  mergePeopleAction,
  savePersonAction,
} from "@/app/actions";
import type { PersonSummary } from "@/lib/queries";
import { ACTIVITY_BADGE_STYLES, formatDuration } from "@/lib/units";

export function PeopleManager({
  people,
  readOnly = false,
}: {
  people: PersonSummary[];
  readOnly?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const [mergingId, setMergingId] = useState<string | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const q = search.trim().toLowerCase();
  const filtered = q
    ? people.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.notes && p.notes.toLowerCase().includes(q))
      )
    : people;

  function clearModes() {
    setEditingId(null);
    setMergingId(null);
    setDeletingId(null);
    setError(null);
  }

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await savePersonAction({ name: newName, notes: newNotes });
        setNewName("");
        setNewNotes("");
        setShowAdd(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add person.");
      }
    });
  }

  function startEdit(p: PersonSummary) {
    clearModes();
    setEditingId(p.id);
    setEditName(p.name);
    setEditNotes(p.notes ?? "");
  }

  function handleSaveEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await savePersonAction({ id, name: editName, notes: editNotes });
        setEditingId(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update person.");
      }
    });
  }

  function startMerge(p: PersonSummary) {
    clearModes();
    const firstTarget = people.find((other) => other.id !== p.id);
    setMergingId(p.id);
    setMergeTargetId(firstTarget?.id ?? "");
  }

  function handleMerge(sourceId: string) {
    if (!mergeTargetId) return;
    setError(null);
    startTransition(async () => {
      try {
        await mergePeopleAction({ sourceId, targetId: mergeTargetId });
        setMergingId(null);
        setMergeTargetId("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to merge people.");
      }
    });
  }

  function handleDelete(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        await deletePersonAction(id);
        setDeletingId(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete person.");
      }
    });
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-500 hover:text-rose-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter people by name or notes..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              setShowAdd((s) => !s);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition self-start cursor-pointer"
          >
            {showAdd ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAdd ? "Close Form" : "Add Person"}
          </button>
        )}
      </div>

      {/* Add Form */}
      {!readOnly && showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">New Person</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Display Name *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Sarah Johnson"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Notes (Optional)
              </label>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="e.g. Saturday run club, marathon training partner..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? "Saving..." : "Save Person"}
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Users className="h-8 w-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700">
            {people.length === 0
              ? "No people tracked yet."
              : "No people match your search."}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {people.length === 0
              ? "Tag someone in any workout's Exercised With field, or add them above."
              : "Try clearing your search filter."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => {
            const isEditing = editingId === p.id;
            const isMerging = mergingId === p.id;
            const isDeleting = deletingId === p.id;
            const mergeCandidates = people.filter((other) => other.id !== p.id);

            return (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                        <Users className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/log?personId=${p.id}`}
                          className="text-sm font-bold text-slate-900 hover:text-emerald-700 block truncate"
                        >
                          {p.name}
                        </Link>
                        {p.notes ? (
                          <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                            {p.notes}
                          </p>
                        ) : (
                          <div className="text-xs text-slate-400">
                            {p.lastWorkoutDate
                              ? `Last together ${p.lastWorkoutDate}`
                              : "No workouts tagged yet"}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold tabular-nums text-slate-900">
                        {p.workoutCount}{" "}
                        <span className="text-xs font-medium text-slate-500">
                          {p.workoutCount === 1 ? "workout" : "workouts"}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {p.totalMiles > 0 ? `${p.totalMiles.toFixed(1)} mi` : ""}
                        {p.totalMiles > 0 && p.totalDurationSec > 0 ? " · " : ""}
                        {p.totalDurationSec > 0 ? formatDuration(p.totalDurationSec) : ""}
                      </div>
                    </div>
                  </div>

                  {/* Activity Badges */}
                  {p.activityTypes.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {p.activityTypes.map((act) => (
                        <span
                          key={act}
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                            ACTIVITY_BADGE_STYLES[act] ?? ACTIVITY_BADGE_STYLES.Other
                          }`}
                        >
                          {act}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Inline Edit Form */}
                  {isEditing && (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, p.id)}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Name
                        </label>
                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Notes
                        </label>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Optional notes..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isPending}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {isPending ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Inline Merge Panel */}
                  {isMerging && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2.5">
                      <div className="text-xs text-amber-900">
                        Move all {p.workoutCount} tagged{" "}
                        {p.workoutCount === 1 ? "workout" : "workouts"} from{" "}
                        <span className="font-semibold">{p.name}</span> into another
                        person, then remove <span className="font-semibold">{p.name}</span>.
                      </div>
                      <select
                        value={mergeTargetId}
                        onChange={(e) => setMergeTargetId(e.target.value)}
                        className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-emerald-500 focus:outline-none"
                      >
                        {mergeCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.workoutCount} workouts)
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setMergingId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isPending || !mergeTargetId}
                          onClick={() => handleMerge(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                        >
                          <GitMerge className="h-3.5 w-3.5" />
                          {isPending ? "Merging..." : "Confirm Merge"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Inline Delete Confirmation */}
                  {isDeleting && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
                      <div className="text-xs text-rose-800">
                        Delete <span className="font-semibold">{p.name}</span>?
                        {p.workoutCount > 0
                          ? ` This will untag them from ${p.workoutCount} ${
                              p.workoutCount === 1 ? "workout" : "workouts"
                            } (your workouts will not be deleted).`
                          : " This person has no tagged workouts."}
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDelete(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isPending ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-500">
                  <div className="tabular-nums truncate">
                    {p.firstWorkoutDate && p.lastWorkoutDate
                      ? p.firstWorkoutDate === p.lastWorkoutDate
                        ? p.lastWorkoutDate
                        : `${p.firstWorkoutDate} – ${p.lastWorkoutDate}`
                      : "Untagged"}
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          isEditing ? setEditingId(null) : startEdit(p)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      {mergeCandidates.length > 0 && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            isMerging ? setMergingId(null) : startMerge(p)
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <GitMerge className="h-3 w-3" />
                          Merge
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          if (isDeleting) {
                            setDeletingId(null);
                          } else {
                            clearModes();
                            setDeletingId(p.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/50 px-2 py-1 font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
