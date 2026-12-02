"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  advanceAfterCompletedWorkout,
  effectiveTemplate,
  rowToSnapshot,
} from "@/lib/domain/programFlow";
import {
  buildWorkoutPrescription,
  workingWeightForSet,
  type WorkoutPrescription,
} from "@/lib/domain/prescription";
import { completedSessionLogsFromPrescription } from "@/lib/domain/sessionLogFromPrescription";
import {
  liftForSession,
  mainLiftIsUpperBody,
  pairedBarbellLift,
} from "@/lib/domain/schedule";
import type { ActiveProgramSnapshot, LiftId } from "@/lib/domain/types";
import { LIFT_LABEL } from "@/lib/domain/types";
import {
  addSession,
  loadProgram,
  loadSettings,
  saveProgram,
  saveSettings,
} from "@/lib/db";
import type { AssistanceTemplateByCategory } from "@/lib/domain/assistanceCatalog";
import type {
  ProgramRow,
  SetLogRow,
  SettingsRow,
  SupplementalLogRow,
} from "@/lib/db/schema";
import {
  AssistanceSection,
  stripAssistanceLines,
  type AssistanceWorkItem,
} from "@/components/AssistanceSection";

const WORKOUT_SAVED_FLASH_MS = 1500;

export default function TodayPage() {
  const [program, setProgram] = useState<ProgramRow | null>(null);
  const [settings, setSettings] = useState<SettingsRow | null>(null);
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const savedFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedFlashTimerRef.current) clearTimeout(savedFlashTimerRef.current);
    };
  }, []);

  function showWorkoutSavedFlash(message: string) {
    setSavedFlash(message);
    if (savedFlashTimerRef.current) clearTimeout(savedFlashTimerRef.current);
    savedFlashTimerRef.current = setTimeout(() => {
      setSavedFlash(null);
      savedFlashTimerRef.current = null;
    }, WORKOUT_SAVED_FLASH_MS);
  }

  useEffect(() => {
    void (async () => {
      const [p, s] = await Promise.all([loadProgram(), loadSettings()]);
      setProgram(p);
      setSettings(s);
    })();
  }, []);

  const snapshot = useMemo(() => (program ? rowToSnapshot(program) : null), [
    program,
  ]);

  const lift = snapshot
    ? liftForSession(snapshot.workoutIndexInMicroWeek)
    : null;

  const supplementalLift = useMemo(() => {
    if (!lift || !settings) return null;
    return settings.supplementalLiftMode === "paired"
      ? pairedBarbellLift(lift)
      : lift;
  }, [lift, settings]);

  const supplementalTm =
    supplementalLift != null && settings
      ? (settings.trainingMaxes[supplementalLift] ?? 0)
      : 0;

  const prescription = useMemo(() => {
    if (!snapshot || !lift || !settings || !supplementalLift) return null;
    const tm = settings.trainingMaxes[lift] ?? 0;
    const template = effectiveTemplate(snapshot);
    return buildWorkoutPrescription({
      lift,
      template,
      phase: snapshot.phase,
      microWeek: snapshot.microWeek,
      tm,
      supplementalLift,
      supplementalTm: settings.trainingMaxes[supplementalLift] ?? 0,
      roundingIncrement: settings.roundingIncrement,
      supplementalBbbPercentOverride: settings.supplementalBbbPercentOverride,
      bbbLeaderMainTopSet: snapshot.bbbLeaderMainTopSet,
    });
  }, [snapshot, lift, settings, supplementalLift]);

  const assistanceTemplateByCategory: AssistanceTemplateByCategory =
    useMemo(() => {
      if (!lift || !settings) return {};
      return mainLiftIsUpperBody(lift)
        ? settings.assistancePresetUpper
        : settings.assistancePresetLower;
    }, [lift, settings]);

  if (!program || !settings || !snapshot) {
    return (
      <p className="text-base text-zinc-400" aria-live="polite">
        Loading…
      </p>
    );
  }

  if (snapshot.pendingTmBump) {
    return (
      <div className="space-y-4 rounded-2xl border border-amber-700/50 bg-amber-950/40 p-6 sm:p-8">
        <h1 className="text-2xl font-semibold text-amber-50 sm:text-3xl">
          Training max review pending
        </h1>
        <p className="text-base leading-relaxed text-amber-100/85 sm:text-lg">
          You finished a 3-week wave. Use the Dashboard to apply or skip bumps
          (and adjust TMs in Setup); then logging can continue.
        </p>
      </div>
    );
  }

  if (!lift || !prescription) {
    return (
      <p className="text-base text-red-400">
        Unable to resolve today&apos;s lift — reset Program progress in Program → Catch up / backfill.
      </p>
    );
  }

  const sessionKey = `${lift}-${snapshot.phase}-${snapshot.microWeek}-${snapshot.workoutIndexInMicroWeek}`;

  return (
    <div className="space-y-4">
      {savedFlash ? (
        <p
          className="rounded-xl border border-emerald-800/60 bg-emerald-950/40 px-4 py-3 text-base text-emerald-400"
          role="status"
          aria-live="polite"
        >
          {savedFlash}
        </p>
      ) : null}
      <TodayLogger
        key={sessionKey}
        program={program}
        setProgram={setProgram}
        settings={settings}
        snapshot={snapshot}
        lift={lift}
        prescription={prescription}
        supplementalTm={supplementalTm}
        assistanceTemplateByCategory={assistanceTemplateByCategory}
        setSettings={setSettings}
        onWorkoutSaved={showWorkoutSavedFlash}
      />
    </div>
  );
}

function TodayLogger({
  program,
  setProgram,
  settings,
  snapshot,
  lift,
  prescription,
  supplementalTm,
  assistanceTemplateByCategory,
  setSettings,
  onWorkoutSaved,
}: {
  program: ProgramRow;
  setProgram: (p: ProgramRow) => void;
  settings: SettingsRow;
  setSettings: (s: SettingsRow) => void;
  snapshot: ActiveProgramSnapshot;
  lift: LiftId;
  prescription: WorkoutPrescription;
  supplementalTm: number;
  assistanceTemplateByCategory: AssistanceTemplateByCategory;
  onWorkoutSaved: (message: string) => void;
}) {
  const [mainChecks, setMainChecks] = useState(
    () => prescription.mainSets.map(() => false),
  );
  const [warmupChecks, setWarmupChecks] = useState(
    () => prescription.warmupSets.map(() => false),
  );
  const [suppChecks, setSuppChecks] = useState(() =>
    prescription.supplemental.map((s) =>
      Array.from({ length: s.sets }, () => false),
    ),
  );
  const [assistanceNotes, setAssistanceNotes] = useState("");
  const [assistanceItems, setAssistanceItems] = useState<AssistanceWorkItem[]>(
    [],
  );
  const [busy, setBusy] = useState(false);

  const tm = settings.trainingMaxes[lift] ?? 0;
  const increment = settings.roundingIncrement;

  async function handleComplete() {
    if (snapshot.pendingTmBump) {
      window.alert(
        "Clear the TM review card on the Dashboard before advancing workouts.",
      );
      return;
    }
    if (tm <= 0) {
      window.alert("Enter a training max for this lift in Setup.");
      return;
    }

    const mainDone =
      mainChecks.length === prescription.mainSets.length
        ? mainChecks
        : prescription.mainSets.map(() => false);

    const warmupDone =
      warmupChecks.length === prescription.warmupSets.length
        ? warmupChecks
        : prescription.warmupSets.map(() => false);

    const allMainDone = mainDone.length > 0 && mainDone.every(Boolean);
    const allWarmupDone =
      prescription.warmupSets.length === 0 ||
      (warmupDone.length > 0 && warmupDone.every(Boolean));
    const supplementalFlatDone =
      prescription.supplemental.length === 0 ||
      suppChecks.every((sets) => sets.length > 0 && sets.every(Boolean));
    const allAssistanceDone =
      assistanceItems.length === 0 ||
      assistanceItems.every((item) => item.completed);

    const confirmed = window.confirm(
      allMainDone &&
        allWarmupDone &&
        supplementalFlatDone &&
        allAssistanceDone
        ? "Save this workout and advance your program calendar?"
        : "Some work is unchecked — still save and advance?",
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      const { warmupSets: allDoneWarmup, mainSets: allDoneMain, supplemental: allDoneSupp } =
        completedSessionLogsFromPrescription({
          prescription,
          tm,
          roundingIncrement: increment,
        });

      const warmupLogs: SetLogRow[] = allDoneWarmup.map((row, idx) => ({
        ...row,
        completed: Boolean(warmupDone[idx]),
      }));

      const mainLogs: SetLogRow[] = allDoneMain.map((row, idx) => ({
        ...row,
        completed: Boolean(mainDone[idx]),
      }));

      const supplementalLogs: SupplementalLogRow[] = allDoneSupp.map(
        (row, supIdx) => {
          const chosen =
            suppChecks[supIdx] ??
            Array.from({ length: row.sets }, () => false);
          return {
            ...row,
            completedSets: chosen,
          };
        },
      );

      const assistanceEntries = stripAssistanceLines(
        assistanceItems.filter((i) => i.completed),
      );

      await addSession({
        createdAt: Date.now(),
        lift,
        phase: snapshot.phase,
        microWeek: snapshot.microWeek,
        workoutIndexInMicroWeek: snapshot.workoutIndexInMicroWeek,
        leaderTemplateId: snapshot.leaderTemplateId,
        anchorTemplateId: snapshot.anchorTemplateId,
        mainSets: mainLogs,
        supplemental: supplementalLogs,
        ...(warmupLogs.length ? { warmupSets: warmupLogs } : {}),
        assistanceNotes: assistanceNotes.trim(),
        ...(assistanceEntries.length > 0
          ? { assistanceEntries }
          : {}),
      });

      const { next, milestones } = advanceAfterCompletedWorkout(snapshot);
      await saveProgram({
        ...program,
        ...next,
      });

      setProgram({ ...program, ...next });
      onWorkoutSaved(`${LIFT_LABEL[lift]} workout saved — calendar advanced.`);
      if (milestones.length) {
        window.alert(milestones.join("\n"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <header className="space-y-2">
        <p className="text-sm font-medium uppercase tracking-wide text-emerald-400 sm:text-base">
          {prescription.phaseLabel}
        </p>
        <h1 className="text-4xl font-semibold text-white sm:text-5xl">
          {LIFT_LABEL[lift]}
        </h1>
        <p className="text-base text-zinc-400 sm:text-lg">
          TM ·{" "}
          <span className="font-medium text-zinc-100">
            {tm ? `${tm} kg` : `set TM in Setup`}
          </span>
        </p>
        <p className="text-sm leading-relaxed text-zinc-500 sm:text-base">
          Session {snapshot.workoutIndexInMicroWeek + 1} of {snapshot.frequency} this micro-wave week · Phase{" "}
          {snapshot.phase === "leader"
            ? "Leader"
            : snapshot.phase === "anchor"
              ? "Anchor"
              : snapshot.phase === "tm_test"
                ? "TM Test"
                : "Deload"}
        </p>
      </header>

      {prescription.warmupSets.length ? (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6">
          <h2 className="text-lg font-medium text-white sm:text-xl">Warmup</h2>
          <div className="space-y-3">
            {prescription.warmupSets.map((set, idx) => {
              const weight = workingWeightForSet(tm, set.percentTm, increment);
              const checked = warmupChecks[idx] ?? false;
              return (
                <label
                  key={`warmup-${set.label}-${idx}`}
                  className="flex cursor-pointer items-start gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-4"
                >
                  <input
                    type="checkbox"
                    className="touch-checkbox mt-1 accent-emerald-500"
                    checked={checked}
                    onChange={(e) =>
                      setWarmupChecks((prev) => {
                        const next = [...prev];
                        next[idx] = e.target.checked;
                        return next;
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-lg font-medium text-white">
                        {set.label}
                      </span>
                      <span className="text-base font-medium text-emerald-300 sm:text-lg">
                        {tm ? `${weight} kg` : "—"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-zinc-500 sm:text-base">
                      {typeof set.repsTarget === "number"
                        ? `Target ${set.repsTarget} crisp reps`
                        : ""}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6">
        <h2 className="text-lg font-medium text-white sm:text-xl">Main work</h2>
        <div className="space-y-3">
          {prescription.mainSets.map((set, idx) => {
            const weight = workingWeightForSet(tm, set.percentTm, increment);
            const checked = mainChecks[idx] ?? false;
            return (
              <label
                key={`${set.label}-${idx}`}
                className="flex cursor-pointer items-start gap-4 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-4"
              >
                <input
                  type="checkbox"
                  className="touch-checkbox mt-1 accent-emerald-500"
                  checked={checked}
                  onChange={(e) =>
                    setMainChecks((prev) => {
                      const next = [...prev];
                      next[idx] = e.target.checked;
                      return next;
                    })
                  }
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-medium text-white">
                      {set.label}
                    </span>
                    <span className="text-base font-medium text-emerald-300 sm:text-lg">
                      {tm ? `${weight} kg` : "—"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-zinc-500 sm:text-base">
                    {set.repsTarget === "amrap"
                      ? "Leave reps in the tank unless it's test week."
                      : typeof set.repsTarget === "number"
                        ? `Target ${set.repsTarget} crisp reps`
                        : ""}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {prescription.supplemental.length ? (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-lg font-medium text-white sm:text-xl">
              Supplemental
            </h2>
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-xl border border-zinc-600 bg-zinc-800 px-4 py-2 text-base font-medium text-zinc-100 hover:border-zinc-500 hover:bg-zinc-700 active:bg-zinc-800"
              onClick={() =>
                setSuppChecks(
                  prescription.supplemental.map((block) =>
                    Array.from({ length: block.sets }, () => true),
                  ),
                )
              }
            >
              Mark all sets done
            </button>
          </div>
          {prescription.supplemental.map((block, blockIdx) => (
            <div key={block.label} className="space-y-3">
              <div className="flex flex-wrap justify-between gap-3 text-base sm:text-lg">
                <span className="font-medium text-zinc-300">{block.label}</span>
                <span className="font-medium text-emerald-300">
                  {supplementalTm
                    ? `${block.prescribedWeight} kg · ${Math.round(block.fractionTm * 100)}% TM`
                    : "—"}{" "}
                  × {block.reps} × {block.sets} sets
                </span>
              </div>
              <div className="grid gap-2 sm:grid-cols-4 md:grid-cols-5">
                {Array.from({ length: block.sets }).map((_, setIdx) => (
                  <label
                    key={`${block.label}-${setIdx}`}
                    className="flex min-h-11 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2.5 text-base text-zinc-300 sm:justify-center sm:gap-2"
                  >
                    <input
                      type="checkbox"
                      className="touch-checkbox accent-emerald-500"
                      checked={suppChecks[blockIdx]?.[setIdx] ?? false}
                      onChange={(e) =>
                        setSuppChecks((prev) => {
                          const next = prev.map((arr) => [...arr]);
                          if (!next[blockIdx]) {
                            next[blockIdx] = Array.from(
                              { length: block.sets },
                              () => false,
                            );
                          }
                          next[blockIdx][setIdx] = e.target.checked;
                          return next;
                        })
                      }
                    />
                    Set {setIdx + 1}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <AssistanceSection
        hint={prescription.assistanceHint}
        notes={assistanceNotes}
        onNotesChange={setAssistanceNotes}
        items={assistanceItems}
        onItemsChange={setAssistanceItems}
        templateByCategory={assistanceTemplateByCategory}
        customExercises={settings.customAssistanceExercises}
        onCustomExercisesChange={(next) => {
          const nextSettings = {
            ...settings,
            customAssistanceExercises: next,
          };
          setSettings(nextSettings);
          void saveSettings(nextSettings);
        }}
      />

      <button
        type="button"
        disabled={busy}
        aria-busy={busy}
        aria-label={busy ? "Saving workout" : "Complete workout"}
        className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-20 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-black shadow-lg hover:bg-emerald-500 disabled:opacity-50 active:bg-emerald-600"
        onClick={() => void handleComplete()}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-7 w-7"
          aria-hidden="true"
        >
          <path d="M5 13l4 4L19 7" />
        </svg>
      </button>
    </div>
  );
}
