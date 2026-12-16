"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Archive, RotateCcw, Footprints, Bike, X, Pencil } from "lucide-react";
import { saveEquipmentAction, toggleEquipmentRetiredAction } from "@/app/actions";

export interface EquipmentRow {
  id: string;
  activityType: string;
  name: string;
  make: string | null;
  model: string | null;
  serial: string | null;
  purchaseDate: string | null;
  priceUsd: number | null;
  size: string | null;
  initialMiles: number;
  totalMiles: number;
  costPerMile: number | null;
  retired: boolean;
  notes: string | null;
  workoutCount: number;
  lastUsed: string | null;
}

export function EquipmentManager({
  items,
  defaultDate,
  readOnly = false,
}: {
  items: EquipmentRow[];
  defaultDate: string;
  readOnly?: boolean;
}) {
  const [tab, setTab] = useState<"active" | "retired">("active");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingRetired, setEditingRetired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [activityType, setActivityType] = useState("Run");
  const [name, setName] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(defaultDate);
  const [priceUsd, setPriceUsd] = useState("");
  const [size, setSize] = useState("");
  const [initialMiles, setInitialMiles] = useState("0");
  const [notes, setNotes] = useState("");

  const activeItems = items.filter((i) => !i.retired);
  const retiredItems = items.filter((i) => i.retired);
  const visible = tab === "active" ? activeItems : retiredItems;

  function resetForm() {
    setEditingId(null);
    setEditingRetired(false);
    setActivityType("Run");
    setName("");
    setMake("");
    setModel("");
    setSerial("");
    setPurchaseDate(defaultDate);
    setPriceUsd("");
    setSize("");
    setInitialMiles("0");
    setNotes("");
    setError(null);
  }

  function startEdit(g: EquipmentRow) {
    setError(null);
    setEditingId(g.id);
    setEditingRetired(g.retired);
    setActivityType(g.activityType);
    setName(g.name);
    setMake(g.make ?? "");
    setModel(g.model ?? "");
    setSerial(g.serial ?? "");
    setPurchaseDate(g.purchaseDate ?? "");
    setPriceUsd(g.priceUsd != null ? g.priceUsd.toFixed(2) : "");
    setSize(g.size ?? "");
    setInitialMiles(g.initialMiles > 0 ? String(Number(g.initialMiles.toFixed(1))) : "0");
    setNotes(g.notes ?? "");
    setShowForm(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        await saveEquipmentAction({
          id: editingId ?? undefined,
          activityType,
          name: name.trim(),
          make,
          model,
          serial,
          purchaseDate,
          priceUsd,
          size,
          initialMiles,
          retired: editingId ? editingRetired : false,
          notes,
        });
        resetForm();
        setShowForm(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save equipment.");
      }
    });
  }

  function handleToggleRetired(g: EquipmentRow) {
    setError(null);
    startTransition(async () => {
      try {
        await toggleEquipmentRetiredAction(g.id, !g.retired);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update equipment status.");
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 self-start">
          <button
            type="button"
            onClick={() => setTab("active")}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === "active" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            Active ({activeItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("retired")}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              tab === "retired" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
            }`}
          >
            Retired ({retiredItems.length})
          </button>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              if (showForm) {
                setShowForm(false);
                resetForm();
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition self-start cursor-pointer"
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showForm ? "Close Form" : "Add Gear / Shoe"}
          </button>
        )}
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

      {!readOnly && showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? "Edit Equipment" : "New Equipment"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Activity</label>
              <select
                value={activityType}
                onChange={(e) => setActivityType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="Run">Run (Shoes)</option>
                <option value="Bike">Bike</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Display Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Brooks Adrenaline 25 GTS (Blue)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Brand / Make</label>
              <input
                type="text"
                value={make}
                onChange={(e) => setMake(e.target.value)}
                placeholder="Brooks"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Model</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="Adrenaline 25 GTS"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Purchase Date</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Price (USD)</label>
              <input
                type="number"
                step="0.01"
                value={priceUsd}
                onChange={(e) => setPriceUsd(e.target.value)}
                placeholder="130.00"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Size</label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="8.50"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Initial Miles
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={initialMiles}
                onChange={(e) => setInitialMiles(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Serial / Pair #
              </label>
              <input
                type="text"
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                placeholder="Optional"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional notes on fit, wear, rotation..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowForm(false);
                }}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? "Saving..." : editingId ? "Update Gear" : "Save Gear"}
            </button>
          </div>
        </form>
      )}

      {/* Gear Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visible.map((g) => {
          const isShoe = g.activityType === "Run";
          const pct = Math.min(100, Math.round((g.totalMiles / (isShoe ? 450 : 3000)) * 100));
          const barColor =
            isShoe && g.totalMiles >= 400
              ? "bg-rose-500"
              : isShoe && g.totalMiles >= 300
                ? "bg-amber-500"
                : "bg-emerald-500";
          return (
            <div
              key={g.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      {isShoe ? <Footprints className="h-4 w-4" /> : <Bike className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <Link
                        href={`/log?equipmentId=${g.id}`}
                        className="text-sm font-bold text-slate-900 hover:text-emerald-700 block truncate"
                      >
                        {g.name}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {g.activityType}
                        {g.size ? ` · Size ${g.size}` : ""}
                        {g.purchaseDate ? ` · Bought ${g.purchaseDate}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold tabular-nums text-slate-900">
                      {g.totalMiles.toFixed(1)} mi
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {g.workoutCount} workouts
                    </div>
                  </div>
                </div>

                {!g.retired && (
                  <div className="mt-3">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                    {isShoe && (
                      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                        <span>{pct}% of 450 mi wear target</span>
                        <span>{Math.max(0, 450 - g.totalMiles).toFixed(0)} mi remaining</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-500">
                <div className="space-x-3 tabular-nums">
                  {g.priceUsd != null && <span>${g.priceUsd.toFixed(2)}</span>}
                  {g.costPerMile != null && <span>${g.costPerMile.toFixed(2)}/mi</span>}
                  {g.lastUsed && <span>Last: {g.lastUsed}</span>}
                </div>
                {!readOnly && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => startEdit(g)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleToggleRetired(g)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      {g.retired ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" /> Reactivate
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" /> Retire
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
