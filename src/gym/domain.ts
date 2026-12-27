import type { ExerciseTarget, SessionExercise, WorkoutSchedule, WorkoutSession } from './models.ts';

export function localWorkoutDate(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant);
  const part = (name: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateTargets(targets: ExerciseTarget[]): string[] {
  const errors: string[] = [];
  if (!targets.length || targets.length > 50) errors.push('Use between 1 and 50 exercises.');
  const ids = new Set<string>();
  for (const item of targets) {
    if (!item.entryId || ids.has(item.entryId)) errors.push('Entry IDs must be unique.');
    ids.add(item.entryId);
    if (!item.exerciseId || !item.nameSnapshot.trim()) errors.push('Exercise details are required.');
    if (!Number.isInteger(item.targetSets) || item.targetSets < 1 || item.targetSets > 30)
      errors.push('Target sets must be between 1 and 30.');
    if (!Number.isInteger(item.targetReps) || item.targetReps < 1) errors.push('Target reps must be positive.');
    if (item.targetWeightKg !== null && (!Number.isFinite(item.targetWeightKg) || item.targetWeightKg < 0))
      errors.push('Weight must be a nonnegative number.');
    if (item.loadType === 'bodyweight' && item.targetWeightKg !== null)
      errors.push('Bodyweight targets should have no external weight.');
  }
  return errors;
}

type ScheduleRange = Pick<WorkoutSchedule, 'isActive' | 'planId' | 'weekday' | 'startDate' | 'endDate'>;
export function schedulesOverlap(a: ScheduleRange, b: ScheduleRange): boolean {
  return a.isActive && b.isActive && a.planId === b.planId &&
    a.weekday === b.weekday && a.startDate <= (b.endDate ?? '9999-12-31') &&
    b.startDate <= (a.endDate ?? '9999-12-31');
}

// Cancelled attempts do not block a retry. A caller can separately confirm an
// intentional additional session when this returns a match.
export function findScheduledDuplicate(
  sessions: WorkoutSession[], scheduleId: string, workoutDate: string,
): WorkoutSession | undefined {
  return sessions.find(session => session.scheduleId === scheduleId &&
    session.workoutDate === workoutDate && session.status !== 'cancelled');
}

// Calendar arithmetic on UTC date labels avoids daylight-saving hour shifts.
export function mondayOfWeek(date: string): string {
  if (!isCalendarDate(date)) throw new Error('Invalid calendar date.');
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

// Copy target values so later plan edits cannot alter the session draft.
export function snapshotExercises(targets: ExerciseTarget[]): WorkoutSession['exercises'] {
  return targets.map(target => ({ ...target, completedSets: [] }));
}

// Update a live session's targets without discarding recorded sets.
export function reconcileSessionTargets(targets: ExerciseTarget[], current: SessionExercise[]): SessionExercise[] {
  const byId = new Map(current.map(exercise => [exercise.entryId, exercise]));
  const result = targets.map(target => {
    const previous = byId.get(target.entryId);
    byId.delete(target.entryId);
    const sets = previous?.exerciseId === target.exerciseId ? previous.completedSets : [];
    const byNumber = new Map(sets.map(set => [set.setNumber, set]));
    const completedSets = Array.from({ length: target.targetSets }, (_, index) => {
      const setNumber = index + 1;
      const old = byNumber.get(setNumber);
      if (old?.completed) return { ...old };
      return { setNumber, reps: target.targetReps, weightKg: target.targetWeightKg ?? 0, completed: false, completedAt: null };
    });
    for (const set of sets) {
      if (set.completed && set.setNumber > target.targetSets) completedSets.push({ ...set });
    }
    return { ...target, completedSets };
  });
  // Retain removed exercises if they contain recorded work.
  for (const exercise of byId.values()) {
    if (exercise.completedSets.some(set => set.completed)) {
      result.push({ ...exercise, completedSets: exercise.completedSets.filter(set => set.completed).map(set => ({ ...set })) });
    }
  }
  return result;
}

export function sessionTargetsMatch(targets: ExerciseTarget[], current: SessionExercise[]): boolean {
  const targetIds = new Set(targets.map(target => target.entryId));
  if (current.some(exercise => !targetIds.has(exercise.entryId) &&
    (!exercise.completedSets.length || exercise.completedSets.some(set => !set.completed)))) return false;
  return targets.every(target => {
    const exercise = current.find(item => item.entryId === target.entryId);
    return !!exercise && exercise.exerciseId === target.exerciseId && exercise.nameSnapshot === target.nameSnapshot &&
      exercise.loadType === target.loadType && exercise.targetSets === target.targetSets &&
      exercise.targetReps === target.targetReps && (exercise.targetWeightKg ?? 0) === (target.targetWeightKg ?? 0);
  });
}

export function completedStatistics(sessions: WorkoutSession[]) {
  const completed = sessions.filter(s => s.status === 'completed' && s.completedAt !== null);
  let volumeKg = 0;
  let maxWeightKg = 0;
  for (const session of completed) {
    for (const exercise of session.exercises) {
      for (const set of exercise.completedSets) {
        if (!set.completed || set.reps <= 0) continue;
        const weight = set.weightKg ?? 0;
        volumeKg += weight * set.reps;
        maxWeightKg = Math.max(maxWeightKg, weight);
      }
    }
  }
  return { sessionCount: completed.length, volumeKg, maxWeightKg,
    dates: [...new Set(completed.map(s => s.workoutDate))].sort() };
}
