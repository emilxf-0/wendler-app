import { describe, expect, it } from "vitest";
import {
  assistanceSetsVary,
  computeBestAssistanceForExercise,
  findLatestSessionForExercise,
  formatAssistanceBestResult,
  longestConsecutiveMatchingSets,
  setsToWorkoutRows,
  summarizeSetsForBulkAdd,
} from "@/lib/domain/assistanceBest";
import type { SessionRow } from "@/lib/db/schema";

function session(
  createdAt: number,
  entries: SessionRow["assistanceEntries"],
): SessionRow {
  return {
    createdAt,
    lift: "bench",
    phase: "leader",
    microWeek: 1,
    workoutIndexInMicroWeek: 0,
    leaderTemplateId: "bbb",
    anchorTemplateId: "original_anchor",
    mainSets: [],
    supplemental: [],
    assistanceNotes: "",
    assistanceEntries: entries,
  };
}

describe("assistanceBest", () => {
  it("prefers more reps over heavier weight", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_dips", reps: 20, weightKg: 50 },
      ]),
    ]);
    expect(best).toEqual({ sets: 1, reps: 30, weightKg: null });
    expect(formatAssistanceBestResult(best!)).toBe("1x30@BW");
  });

  it("prefers heavier weight at the same reps", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [
        { exerciseId: "push_dips", reps: 10, weightKg: null },
        { exerciseId: "push_dips", reps: 10, weightKg: 25 },
      ]),
    ]);
    expect(best).toEqual({ sets: 1, reps: 10, weightKg: 25 });
    expect(formatAssistanceBestResult(best!)).toBe("1x10@25kg");
  });

  it("counts consecutive matching sets in a workout", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_dips", reps: 30, weightKg: null },
      ]),
    ]);
    expect(best).toEqual({ sets: 2, reps: 30, weightKg: null });
    expect(formatAssistanceBestResult(best!)).toBe("2x30@BW");
  });

  it("counts matching sets back-to-back for the same movement", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_pushups", reps: 20, weightKg: null },
        { exerciseId: "push_dips", reps: 30, weightKg: null },
      ]),
    ]);
    expect(best?.sets).toBe(2);
  });

  it("does not combine non-consecutive sets of the same movement", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_dips", reps: 20, weightKg: null },
        { exerciseId: "push_dips", reps: 30, weightKg: null },
      ]),
    ]);
    expect(best?.sets).toBe(1);
  });

  it("uses the longest streak across sessions", () => {
    const best = computeBestAssistanceForExercise("push_dips", [
      session(1, [{ exerciseId: "push:dips", reps: 30, weightKg: null }]),
      session(2, [
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_dips", reps: 30, weightKg: null },
        { exerciseId: "push_dips", reps: 30, weightKg: null },
      ]),
    ]);
    expect(best).toEqual({ sets: 3, reps: 30, weightKg: null });
  });

  it("expands legacy compound rows as BW sets", () => {
    const best = computeBestAssistanceForExercise("core_plank", [
      session(1, [{ exerciseId: "core_plank", sets: 2, reps: 45 }]),
    ]);
    expect(best).toEqual({ sets: 2, reps: 45, weightKg: null });
  });

  it("longestConsecutiveMatchingSets returns zero for empty runs", () => {
    expect(
      longestConsecutiveMatchingSets(
        [{ reps: 10, weightKg: null }],
        { reps: 20, weightKg: null },
      ),
    ).toBe(0);
  });
});

describe("findLatestSessionForExercise", () => {
  it("returns the most recent session with the exercise", () => {
    const latest = findLatestSessionForExercise("push_dips", [
      session(300, [
        { exerciseId: "push_dips", reps: 12, weightKg: null },
      ]),
      session(100, [
        { exerciseId: "push_dips", reps: 8, weightKg: 20 },
      ]),
    ]);
    expect(latest?.session.createdAt).toBe(300);
    expect(latest?.sets).toEqual([{ reps: 12, weightKg: null }]);
  });

  it("returns null when the exercise was never logged", () => {
    expect(
      findLatestSessionForExercise("push_dips", [
        session(100, [
          { exerciseId: "push_pushups", reps: 20, weightKg: null },
        ]),
      ]),
    ).toBeNull();
  });
});

describe("summarizeSetsForBulkAdd", () => {
  it("maps last-session sets into bulk-add fields", () => {
    expect(
      summarizeSetsForBulkAdd("push_dips", [
        { reps: 30, weightKg: null },
        { reps: 30, weightKg: null },
      ]),
    ).toEqual({
      exerciseId: "push_dips",
      sets: 2,
      reps: 30,
      weightKg: null,
    });
  });

  it("uses the first set when reps or weight vary", () => {
    expect(
      summarizeSetsForBulkAdd("push_dips", [
        { reps: 12, weightKg: 20 },
        { reps: 10, weightKg: 20 },
      ]),
    ).toEqual({
      exerciseId: "push_dips",
      sets: 2,
      reps: 12,
      weightKg: 20,
    });
  });
});

describe("assistanceSetsVary", () => {
  it("is false when all sets match", () => {
    expect(
      assistanceSetsVary([
        { reps: 10, weightKg: null },
        { reps: 10, weightKg: null },
      ]),
    ).toBe(false);
  });

  it("is true when reps or weight differ", () => {
    expect(
      assistanceSetsVary([
        { reps: 12, weightKg: 20 },
        { reps: 10, weightKg: 20 },
      ]),
    ).toBe(true);
  });
});

describe("setsToWorkoutRows", () => {
  it("maps each set to a workout row", () => {
    expect(
      setsToWorkoutRows("push_dips", [
        { reps: 12, weightKg: 20 },
        { reps: 10, weightKg: 25 },
      ]),
    ).toEqual([
      { exerciseId: "push_dips", reps: 12, weightKg: 20 },
      { exerciseId: "push_dips", reps: 10, weightKg: 25 },
    ]);
  });
});
