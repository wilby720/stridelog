"use client";

import { Fragment, useState, useTransition } from "react";
import Link from "next/link";
import {
  Check,
  GitMerge,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteCourseAction,
  mergeCoursesAction,
  saveCourseAction,
} from "@/app/actions";
import type { CourseSummary } from "@/lib/queries";
import { formatDistance, formatDuration } from "@/lib/units";

export function CoursesManager({
  courses,
  initialSearch = "",
  readOnly = false,
}: {
  courses: CourseSummary[];
  initialSearch?: string;
  readOnly?: boolean;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [tab, setTab] = useState<"all" | "unused">("all");
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSurface, setNewSurface] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSurface, setEditSurface] = useState("");

  const [mergingId, setMergingId] = useState<string | null>(null);
  const [mergeFilter, setMergeFilter] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const unusedCount = courses.filter((c) => c.workoutCount === 0).length;

  const q = search.trim().toLowerCase();
  const filtered = courses.filter((c) => {
    if (tab === "unused" && c.workoutCount > 0) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.surface && c.surface.toLowerCase().includes(q))
    );
  });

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
        await saveCourseAction({ name: newName, surface: newSurface });
        setNewName("");
        setNewSurface("");
        setShowAdd(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to add course.");
      }
    });
  }

  function startEdit(c: CourseSummary) {
    clearModes();
    setEditingId(c.id);
    setEditName(c.name);
    setEditSurface(c.surface ?? "");
  }

  function handleSaveEdit(e: React.FormEvent, id: string) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await saveCourseAction({ id, name: editName, surface: editSurface });
        setEditingId(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update course.");
      }
    });
  }

  function startMerge(c: CourseSummary) {
    clearModes();
    const firstTarget = courses.find((other) => other.id !== c.id);
    setMergingId(c.id);
    setMergeFilter("");
    setMergeTargetId(firstTarget?.id ?? "");
  }

  function handleMerge(sourceId: string, targetId: string) {
    if (!targetId) return;
    setError(null);
    startTransition(async () => {
      try {
        await mergeCoursesAction({ sourceId, targetId });
        setMergingId(null);
        setMergeTargetId("");
        setMergeFilter("");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to merge courses.");
      }
    });
  }

  function handleDelete(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        await deleteCourseAction(id);
        setDeletingId(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to delete course.");
      }
    });
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-600" />
          <h2 className="text-lg font-bold text-slate-900">
            Course &amp; Route Library
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            ({filtered.length}
            {filtered.length !== courses.length ? ` of ${courses.length}` : ""})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unusedCount > 0 && (
            <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5">
              <button
                type="button"
                onClick={() => setTab("all")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  tab === "all"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                All ({courses.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("unused")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  tab === "unused"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600"
                }`}
              >
                Unused ({unusedCount})
              </button>
            </div>
          )}

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter courses..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setShowAdd((s) => !s);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
            >
              {showAdd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showAdd ? "Close" : "Add Course"}
            </button>
          )}
        </div>
      </div>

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

      {!readOnly && showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-900">New Course</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Course Name *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. zorinsky"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Surface (Optional)
              </label>
              <input
                type="text"
                value={newSurface}
                onChange={(e) => setNewSurface(e.target.value)}
                placeholder="e.g. Road, Trail, Track, Treadmill"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? "Saving..." : "Save Course"}
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Course Name</th>
                <th className="py-3 px-4 text-right">Workouts</th>
                <th className="py-3 px-4 text-right">Avg Distance</th>
                <th className="py-3 px-4 text-right">Best Time</th>
                <th className="py-3 px-4 text-right">Last Used</th>
                {!readOnly && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={readOnly ? 5 : 6} className="py-10 text-center text-slate-500 text-sm">
                    No courses match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isEditing = editingId === c.id;
                  const isMerging = mergingId === c.id;
                  const isDeleting = deletingId === c.id;

                  const mf = mergeFilter.trim().toLowerCase();
                  const mergeCandidates = isMerging
                    ? courses.filter(
                        (other) =>
                          other.id !== c.id &&
                          (!mf || other.name.toLowerCase().includes(mf))
                      )
                    : [];

                  const effectiveMergeTargetId = mergeCandidates.some(
                    (cand) => cand.id === mergeTargetId
                  )
                    ? mergeTargetId
                    : mergeCandidates[0]?.id ?? "";

                  return (
                    <Fragment key={c.id}>
                      <tr className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-medium text-slate-900">
                          <div className="inline-flex items-center gap-2 flex-wrap">
                            <Link
                              href={`/log?courseId=${c.id}`}
                              className="hover:text-emerald-700"
                            >
                              {c.name}
                            </Link>
                            {c.surface && (
                              <span className="rounded bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[10px] font-medium">
                                {c.surface}
                              </span>
                            )}
                            {c.hasGps && (
                              <span className="rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold">
                                GPS
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-700">
                          {c.workoutCount}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 whitespace-nowrap">
                          {c.avgDistM ? formatDistance(c.avgDistM, null, "mi") : "—"}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatDuration(c.bestDurationSec)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-slate-500 whitespace-nowrap">
                          {c.lastUsed || "—"}
                        </td>
                        {!readOnly && (
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  isEditing ? setEditingId(null) : startEdit(c)
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </button>
                              {courses.length > 1 && (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() =>
                                    isMerging ? setMergingId(null) : startMerge(c)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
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
                                    setDeletingId(c.id);
                                  }
                                }}
                                aria-label={`Delete ${c.name}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/50 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>

                      {/* Inline Edit Row */}
                      {!readOnly && isEditing && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={6} className="px-4 py-3">
                            <form
                              onSubmit={(e) => handleSaveEdit(e, c.id)}
                              className="flex flex-col sm:flex-row sm:items-end gap-3"
                            >
                              <div className="flex-1">
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Course Name
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                                />
                              </div>
                              <div className="sm:w-52">
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  Surface
                                </label>
                                <input
                                  type="text"
                                  value={editSurface}
                                  onChange={(e) => setEditSurface(e.target.value)}
                                  placeholder="Optional (e.g. Road, Trail)"
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="submit"
                                  disabled={isPending}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  {isPending ? "Saving..." : "Save"}
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}

                      {/* Inline Merge Row */}
                      {isMerging && (
                        <tr className="bg-amber-50/70">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="space-y-2.5">
                              <div className="text-xs text-amber-900">
                                Reassign all{" "}
                                <span className="font-semibold">{c.workoutCount}</span>{" "}
                                {c.workoutCount === 1 ? "workout" : "workouts"} from{" "}
                                <span className="font-semibold">{c.name}</span> into the
                                target course below, then delete{" "}
                                <span className="font-semibold">{c.name}</span>.
                              </div>
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <input
                                  type="text"
                                  value={mergeFilter}
                                  onChange={(e) => setMergeFilter(e.target.value)}
                                  placeholder="Search target course..."
                                  className="sm:w-56 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                                />
                                <select
                                  value={effectiveMergeTargetId}
                                  onChange={(e) => setMergeTargetId(e.target.value)}
                                  className="flex-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-emerald-500 focus:outline-none"
                                >
                                  {mergeCandidates.length === 0 ? (
                                    <option value="">No matching courses</option>
                                  ) : (
                                    mergeCandidates.map((cand) => (
                                      <option key={cand.id} value={cand.id}>
                                        {cand.name} ({cand.workoutCount} workouts)
                                      </option>
                                    ))
                                  )}
                                </select>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => setMergingId(null)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isPending || !effectiveMergeTargetId}
                                    onClick={() => handleMerge(c.id, effectiveMergeTargetId)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                                  >
                                    <GitMerge className="h-3.5 w-3.5" />
                                    {isPending ? "Merging..." : "Confirm Merge"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}

                      {/* Inline Delete Confirmation Row */}
                      {isDeleting && (
                        <tr className="bg-rose-50/80">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="text-xs text-rose-800">
                                Delete <span className="font-semibold">{c.name}</span>?
                                {c.workoutCount > 0
                                  ? ` This will clear the course from ${c.workoutCount} ${
                                      c.workoutCount === 1 ? "workout" : "workouts"
                                    } (your workouts will not be deleted).`
                                  : " This course has no workouts assigned."}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setDeletingId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleDelete(c.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  {isPending ? "Deleting..." : "Delete"}
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
