"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { assistanceDisplayName } from "@/lib/domain/assistanceCatalog";
import type { CustomAssistanceExercise } from "@/lib/domain/assistanceCatalog";
import {
  assistanceSetsVary,
  findLatestSessionForExercise,
  formatAssistanceSetLine,
  setsToWorkoutRows,
  summarizeSetsForBulkAdd,
  type AssistanceBulkAddValues,
} from "@/lib/domain/assistanceBest";
import { LIFT_LABEL } from "@/lib/domain/types";
import type { SessionRow } from "@/lib/db/schema";

type AssistanceWorkoutRow = {
  exerciseId: string;
  reps: number;
  weightKg: number | null;
};

export function AssistanceLastSession({
  exerciseId,
  resolveExerciseId,
  customExercises,
  sessions,
  onApplyToBulkAdd,
  onAddVariedSets,
}: {
  exerciseId: string;
  /** Resolve typed movement text when the picker has not committed yet. */
  resolveExerciseId?: () => string;
  customExercises: CustomAssistanceExercise[];
  sessions: SessionRow[];
  /** Uniform last session — fills bulk-add fields. */
  onApplyToBulkAdd?: (values: AssistanceBulkAddValues) => void;
  /** Varied last session — adds each set to the workout checklist. */
  onAddVariedSets?: (rows: AssistanceWorkoutRow[]) => void;
}) {
  const dialogId = useId();
  const [open, setOpen] = useState(false);
  const [lookupId, setLookupId] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const latest = useMemo(
    () =>
      lookupId
        ? findLatestSessionForExercise(lookupId, sessions)
        : null,
    [lookupId, sessions],
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function openDialog() {
    const id = resolveExerciseId?.() || exerciseId;
    setLookupId(id);
    setOpen(true);
  }

  function closeDialog() {
    setOpen(false);
  }

  function toggleDialog() {
    if (open) closeDialog();
    else openDialog();
  }

  const label = lookupId
    ? assistanceDisplayName(lookupId, customExercises)
    : null;

  const setsVary = latest ? assistanceSetsVary(latest.sets) : false;

  const bulkValues = useMemo(
    () =>
      latest && !setsVary
        ? summarizeSetsForBulkAdd(lookupId, latest.sets)
        : null,
    [latest, lookupId, setsVary],
  );

  const canApply =
    latest != null &&
    lookupId !== "" &&
    (setsVary ? onAddVariedSets : onApplyToBulkAdd && bulkValues);

  function handleApply() {
    if (!latest || !lookupId) return;
    if (setsVary) {
      onAddVariedSets?.(setsToWorkoutRows(lookupId, latest.sets));
    } else if (bulkValues) {
      onApplyToBulkAdd?.(bulkValues);
    }
    closeDialog();
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className="min-h-11 rounded-xl border border-zinc-600 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={toggleDialog}
      >
        {open ? "Hide last" : "Last time"}
      </button>

      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/60"
            aria-label="Close last session"
            onClick={closeDialog}
          />
          <div
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-labelledby={`${dialogId}-title`}
            className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-50 mx-auto max-w-sm rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-xl sm:inset-x-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4
                  id={`${dialogId}-title`}
                  className="text-base font-semibold text-white"
                >
                  Last session
                </h4>
                {label ? (
                  <p className="mt-1 text-sm text-zinc-400">{label}</p>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                onClick={closeDialog}
              >
                Close
              </button>
            </div>

            {!lookupId ? (
              <p className="mt-5 text-sm text-zinc-400">
                Select or type a movement first, then open Last time again.
              </p>
            ) : latest ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3">
                  <p className="text-sm font-medium text-zinc-200">
                    {LIFT_LABEL[latest.session.lift]}
                  </p>
                  <time
                    className="mt-1 block text-sm text-zinc-500"
                    dateTime={new Date(latest.session.createdAt).toISOString()}
                  >
                    {new Date(latest.session.createdAt).toLocaleString()}
                  </time>
                  <p className="mt-1 text-xs uppercase tracking-wide text-zinc-600">
                    {latest.session.phase} · Week {latest.session.microWeek}
                  </p>
                </div>
                <ul className="space-y-2">
                  {latest.sets.map((set, index) => (
                    <li
                      key={`${index}-${set.reps}-${set.weightKg}`}
                      className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-sm"
                    >
                      <span className="font-medium text-zinc-300">
                        Set {index + 1}
                      </span>
                      <span className="text-zinc-400">
                        {formatAssistanceSetLine(set)}
                      </span>
                    </li>
                  ))}
                </ul>
                {canApply ? (
                  <div className="space-y-2 border-t border-zinc-800 pt-4">
                    {setsVary ? (
                      <p className="text-xs leading-relaxed text-zinc-500">
                        Reps or weight varied last time — each set will be added
                        to your workout as logged.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="min-h-11 w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600"
                      onClick={handleApply}
                    >
                      {setsVary
                        ? "Add last session to workout"
                        : "Use these values in bulk add"}
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-5 text-sm text-zinc-400">
                No logged sets for this movement yet.
              </p>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
