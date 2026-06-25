import {
  isAssistanceSetRow,
  type AssistanceEntryStored,
  type SessionRow,
} from "@/lib/db/schema";

export type AssistanceSetKey = {
  reps: number;
  weightKg: number | null;
};

export type AssistanceBestResult = AssistanceSetKey & {
  sets: number;
};

function weightSortKey(weightKg: number | null): number {
  return weightKg == null ? Number.NEGATIVE_INFINITY : weightKg;
}

/** Higher is better: reps first, then loaded weight (BW is lowest). */
export function compareAssistancePerformance(
  a: AssistanceSetKey,
  b: AssistanceSetKey,
): number {
  if (a.reps !== b.reps) return a.reps - b.reps;
  return weightSortKey(a.weightKg) - weightSortKey(b.weightKg);
}

export function assistanceSetsMatch(
  a: AssistanceSetKey,
  b: AssistanceSetKey,
): boolean {
  return a.reps === b.reps && a.weightKg === b.weightKg;
}

export function assistanceSetsVary(sets: AssistanceSetKey[]): boolean {
  if (sets.length <= 1) return false;
  const first = sets[0]!;
  return sets.some(
    (set, index) => index > 0 && !assistanceSetsMatch(set, first),
  );
}

export function setsToWorkoutRows(
  exerciseId: string,
  sets: AssistanceSetKey[],
): Array<{ exerciseId: string; reps: number; weightKg: number | null }> {
  return sets.map((set) => ({
    exerciseId,
    reps: set.reps,
    weightKg: set.weightKg,
  }));
}

export function expandAssistanceEntry(
  entry: AssistanceEntryStored,
): AssistanceSetKey[] {
  if (isAssistanceSetRow(entry)) {
    return [{ reps: entry.reps, weightKg: entry.weightKg }];
  }
  return Array.from({ length: entry.sets }, () => ({
    reps: entry.reps,
    weightKg: null,
  }));
}

export function setsForExerciseInSession(
  session: SessionRow,
  exerciseId: string,
): AssistanceSetKey[] {
  const out: AssistanceSetKey[] = [];
  for (const entry of session.assistanceEntries ?? []) {
    if (entry.exerciseId !== exerciseId) continue;
    out.push(...expandAssistanceEntry(entry));
  }
  return out;
}

export function longestConsecutiveMatchingSets(
  sets: AssistanceSetKey[],
  target: AssistanceSetKey,
): number {
  let best = 0;
  let run = 0;
  for (const set of sets) {
    if (assistanceSetsMatch(set, target)) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }
  return best;
}

export function computeBestAssistanceForExercise(
  exerciseId: string,
  sessions: SessionRow[],
): AssistanceBestResult | null {
  let bestKey: AssistanceSetKey | null = null;

  for (const session of sessions) {
    for (const set of setsForExerciseInSession(session, exerciseId)) {
      if (!bestKey || compareAssistancePerformance(set, bestKey) > 0) {
        bestKey = set;
      }
    }
  }

  if (!bestKey) return null;

  let maxStreak = 0;
  for (const session of sessions) {
    const streak = longestConsecutiveMatchingSets(
      setsForExerciseInSession(session, exerciseId),
      bestKey,
    );
    maxStreak = Math.max(maxStreak, streak);
  }

  return {
    ...bestKey,
    sets: Math.max(1, maxStreak),
  };
}

export function formatAssistanceBestResult(result: AssistanceBestResult): string {
  const weight =
    result.weightKg == null ? "BW" : `${result.weightKg}kg`;
  return `${result.sets}x${result.reps}@${weight}`;
}

export function formatAssistanceBestWeight(
  weightKg: number | null,
): string {
  return weightKg == null ? "Bodyweight" : `${weightKg} kg`;
}

export function formatAssistanceSetLine(set: AssistanceSetKey): string {
  const weight =
    set.weightKg == null ? "BW" : `${set.weightKg} kg`;
  return `${set.reps} reps · ${weight}`;
}

export function findLatestSessionForExercise(
  exerciseId: string,
  sessions: SessionRow[],
): { session: SessionRow; sets: AssistanceSetKey[] } | null {
  for (const session of sessions) {
    const sets = setsForExerciseInSession(session, exerciseId);
    if (sets.length > 0) {
      return { session, sets };
    }
  }
  return null;
}

export type AssistanceBulkAddValues = {
  exerciseId: string;
  sets: number;
  reps: number;
  weightKg: number | null;
};

/** Map last-session sets into bulk-add fields (uniform template). */
export function summarizeSetsForBulkAdd(
  exerciseId: string,
  sets: AssistanceSetKey[],
): AssistanceBulkAddValues | null {
  if (sets.length === 0) return null;
  const first = sets[0]!;
  return {
    exerciseId,
    sets: sets.length,
    reps: first.reps,
    weightKg: first.weightKg,
  };
}
