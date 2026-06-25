"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { assistanceDisplayName } from "@/lib/domain/assistanceCatalog";
import type { CustomAssistanceExercise } from "@/lib/domain/assistanceCatalog";
import {
  computeBestAssistanceForExercise,
  formatAssistanceBestResult,
  formatAssistanceBestWeight,
} from "@/lib/domain/assistanceBest";
import type { SessionRow } from "@/lib/db/schema";

export function AssistancePersonalBest({
  exerciseId,
  customExercises,
  sessions,
}: {
  exerciseId: string;
  customExercises: CustomAssistanceExercise[];
  sessions: SessionRow[];
}) {
  const dialogId = useId();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const best = useMemo(
    () =>
      exerciseId
        ? computeBestAssistanceForExercise(exerciseId, sessions)
        : null,
    [exerciseId, sessions],
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  if (!exerciseId) return null;

  const label = assistanceDisplayName(exerciseId, customExercises);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className="min-h-11 rounded-xl border border-zinc-600 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "Hide best" : "Your best"}
      </button>

      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/60"
            aria-label="Close personal best"
            onClick={() => setOpen(false)}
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
                  Personal best
                </h4>
                <p className="mt-1 text-sm text-zinc-400">{label}</p>
              </div>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>

            {best ? (
              <div className="mt-5 space-y-4">
                <p className="text-2xl font-semibold tracking-tight text-emerald-300">
                  {formatAssistanceBestResult(best)}
                </p>
                <dl className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                    <dt className="text-xs uppercase tracking-wide text-zinc-500">
                      Reps
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-white">
                      {best.reps}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                    <dt className="text-xs uppercase tracking-wide text-zinc-500">
                      Weight
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-white">
                      {best.weightKg == null
                        ? "BW"
                        : `${best.weightKg}`}
                    </dd>
                    <dd className="text-xs text-zinc-500">
                      {formatAssistanceBestWeight(best.weightKg)}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-2 py-3">
                    <dt className="text-xs uppercase tracking-wide text-zinc-500">
                      Sets
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-white">
                      {best.sets}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Best is ranked by reps, then weight. Sets count consecutive
                  matching sets in a single workout.
                </p>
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
