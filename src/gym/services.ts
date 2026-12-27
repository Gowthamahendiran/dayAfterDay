import { findScheduledDuplicate, isCalendarDate, reconcileSessionTargets, schedulesOverlap, sessionTargetsMatch, snapshotExercises, validateTargets } from './domain.ts';
import type { CompletedSet, DocumentRecord, SessionStatus, WorkoutPlan, WorkoutSchedule, WorkoutSession } from './models';
import type {
  ExerciseSetRepository,
  GymRepositories,
  NewExerciseSet,
  NewGymRecord,
  NewSessionExercise,
  PlanChanges,
  ScheduleChanges,
  SessionExerciseChanges,
  SessionExerciseRepository,
} from './repositories';

function requireValid(errors: string[]) {
  if (errors.length) throw new Error(errors.join(' '));
}
function validateRange(from: string, through: string) {
  if (!isCalendarDate(from) || !isCalendarDate(through) || from > through)
    throw new Error('Choose a valid calendar date range.');
}
function validateZone(zone: string) {
  try { new Intl.DateTimeFormat('en', { timeZone: zone }).format(); }
  catch { throw new Error('Choose a valid IANA timezone.'); }
}
export class GymService {
  private readonly repositories: GymRepositories;
  constructor(repositories: GymRepositories) { this.repositories = repositories; }

  activePlans() { return this.repositories.plans.getActive(); }
  schedulesForDay(day: Parameters<GymRepositories['schedules']['forWeekday']>[0]) {
    return this.repositories.schedules.forWeekday(day);
  }
  history(from: string, through: string, limit = 20, cursor?: string) {
    validateRange(from, through);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Invalid page size.');
    return this.repositories.sessions.history(from, through, limit, cursor);
  }
  sessionsForPlan(planId: string) { return this.repositories.sessions.forPlan(planId); }
  completedForStatistics(from: string, through: string) {
    validateRange(from, through);
    return this.repositories.sessions.completed(from, through);
  }
  createPlan(plan: NewGymRecord<import('./models').WorkoutPlan>) {
    if (!plan.name.trim() || !plan.category.trim()) throw new Error('Name and category are required.');
    requireValid(validateTargets(plan.exercises));
    return this.repositories.plans.create({ ...plan, name: plan.name.trim() });
  }
  async updatePlan(id: string, changes: PlanChanges) {
    if (!changes.name.trim() || !changes.category.trim()) throw new Error('Name and category are required.');
    requireValid(validateTargets(changes.exercises));
    await this.repositories.plans.update(id, { ...changes, name: changes.name.trim() });
    const sessions = await this.repositories.sessions.forPlan(id);
    for (const session of sessions) {
      await this.refreshSessionPlan(session, changes);
    }
  }

  async refreshSessionPlan(session: DocumentRecord<WorkoutSession>, plan: Pick<WorkoutPlan, 'exercises'>) {
    if (session.status !== 'in_progress' || sessionTargetsMatch(plan.exercises, session.exercises)) return session;
    const exercises = reconcileSessionTargets(plan.exercises, session.exercises);
    await this.repositories.sessions.updateInProgress(session.id, {
      status: 'in_progress', completedAt: null, exercises,
    });
    return { ...session, exercises };
  }
  renamePlan(id: string, name: string) {
    if (!name.trim()) throw new Error('Enter a workout name.');
    return this.repositories.plans.rename(id, name.trim());
  }
  deactivatePlan(id: string) { return this.repositories.plans.deactivate(id); }
  async createSchedule(schedule: NewGymRecord<WorkoutSchedule>) {
    validateZone(schedule.timezone);
    if (!isCalendarDate(schedule.startDate) ||
      (schedule.endDate !== null && (!isCalendarDate(schedule.endDate) || schedule.endDate < schedule.startDate)))
      throw new Error('Invalid schedule date range.');
    const plan = await this.repositories.plans.get(schedule.planId);
    if (!plan?.isActive) throw new Error('An active plan is required.');
    const existing = await this.repositories.schedules.forPlan(schedule.planId);
    if (existing.some(item => schedulesOverlap(item, schedule)))
      throw new Error('This plan already has an overlapping weekday assignment.');
    return this.repositories.schedules.create(schedule);
  }
  deactivateSchedule(id: string) { return this.repositories.schedules.deactivate(id); }
  async startScheduledSession(scheduleId: string, date: string, draft: NewGymRecord<WorkoutSession>, intentionalRepeat = false) {
    if (!isCalendarDate(date)) throw new Error('Invalid workout date.');
    const existing = await this.repositories.sessions.forScheduleDate(scheduleId, date);
    if (!intentionalRepeat && (findScheduledDuplicate(existing, scheduleId, date) ||
      existing.some(session => !session.scheduleId && session.planId === draft.planId && session.status !== 'cancelled')))
      throw new Error('A workout already exists for this schedule and date.');
    const plan = draft.planId ? await this.repositories.plans.get(draft.planId) : null;
    if (!plan?.isActive) throw new Error('An active workout plan is required.');
    return this.repositories.sessions.create({ ...draft, scheduleId, workoutDate: date, status: 'in_progress',
      planNameSnapshot: plan.name, categorySnapshot: plan.category,
      completedAt: null, exercises: snapshotExercises(plan.exercises) });
  }
  async recordSets(session: DocumentRecord<WorkoutSession>, entryId: string, sets: CompletedSet[]) {
    if (session.status !== 'in_progress') throw new Error('Only an in-progress session can be changed.');
    if (!session.exercises.some(e => e.entryId === entryId)) throw new Error('Exercise entry not found.');
    const numbers = new Set<number>();
    for (const set of sets) {
      if (!Number.isInteger(set.setNumber) || set.setNumber < 1 || numbers.has(set.setNumber) ||
        !Number.isInteger(set.reps) || set.reps < 0 ||
        (set.weightKg !== null && (!Number.isFinite(set.weightKg) || set.weightKg < 0)))
        throw new Error('Invalid set details.');
      numbers.add(set.setNumber);
    }
    const exercises = session.exercises.map(e => e.entryId === entryId
      ? { ...e, completedSets: sets.map(set => ({ ...set })) } : e);
    return this.repositories.sessions.updateInProgress(session.id, {
      exercises, status: 'in_progress', completedAt: null,
    });
  }
  finishSession(session: DocumentRecord<WorkoutSession>, completedAt: WorkoutSession['startedAt']) {
    if (session.status !== 'in_progress') throw new Error('Only an in-progress session can be completed.');
    if (!session.exercises.some(e => e.completedSets.some(set => set.completed && set.reps > 0)))
      throw new Error('Record at least one completed set first.');
    return this.repositories.sessions.updateInProgress(session.id, {
      exercises: session.exercises, status: 'completed', completedAt,
    });
  }
  cancelSession(session: DocumentRecord<WorkoutSession>) {
    if (session.status !== 'in_progress') throw new Error('Only an in-progress session can be cancelled.');
    return this.repositories.sessions.updateInProgress(session.id, {
      exercises: session.exercises, status: 'cancelled', completedAt: null,
    });
  }

  private requireExercisesRepo(): SessionExerciseRepository {
    if (!this.repositories.exercises) {
      throw new Error('SessionExerciseRepository is not configured.');
    }
    return this.repositories.exercises;
  }

  private requireSetsRepo(): ExerciseSetRepository {
    if (!this.repositories.sets) {
      throw new Error('ExerciseSetRepository is not configured.');
    }
    return this.repositories.sets;
  }

  allPlans() { return this.repositories.plans.getAll(); }
  getPlan(id: string) { return this.repositories.plans.get(id); }
  deletePlan(id: string) { return this.repositories.plans.delete(id); }

  allSchedules() { return this.repositories.schedules.getAll(); }
  getSchedule(id: string) { return this.repositories.schedules.get(id); }
  updateSchedule(id: string, changes: ScheduleChanges) {
    validateZone(changes.timezone);
    if (!isCalendarDate(changes.startDate) ||
      (changes.endDate !== null && (!isCalendarDate(changes.endDate) || changes.endDate < changes.startDate)))
      throw new Error('Invalid schedule date range.');
    return this.repositories.schedules.update(id, changes);
  }
  deleteSchedule(id: string) { return this.repositories.schedules.delete(id); }

  getSession(id: string) { return this.repositories.sessions.get(id); }
  updateSessionStatus(id: string, status: SessionStatus) {
    return this.repositories.sessions.updateStatus(id, status);
  }
  completeSession(id: string) { return this.repositories.sessions.complete(id); }
  deleteSession(id: string) { return this.repositories.sessions.delete(id); }

  addSessionExercise(sessionId: string, exercise: NewSessionExercise, entryId?: string) {
    return this.requireExercisesRepo().addExercise(sessionId, exercise, entryId);
  }
  getSessionExercises(sessionId: string) {
    return this.requireExercisesRepo().getExercises(sessionId);
  }
  updateSessionExercise(sessionId: string, exerciseEntryId: string, changes: SessionExerciseChanges) {
    return this.requireExercisesRepo().updateExercise(sessionId, exerciseEntryId, changes);
  }
  removeSessionExercise(sessionId: string, exerciseEntryId: string) {
    return this.requireExercisesRepo().removeExercise(sessionId, exerciseEntryId);
  }

  createExerciseSet(sessionId: string, exerciseEntryId: string, set: NewExerciseSet) {
    return this.requireSetsRepo().createSet(sessionId, exerciseEntryId, set);
  }
  getExerciseSets(sessionId: string, exerciseEntryId: string) {
    return this.requireSetsRepo().getSets(sessionId, exerciseEntryId);
  }
  updateSetReps(sessionId: string, exerciseEntryId: string, setId: string, reps: number) {
    return this.requireSetsRepo().updateReps(sessionId, exerciseEntryId, setId, reps);
  }
  updateSetWeight(sessionId: string, exerciseEntryId: string, setId: string, weightKg: number) {
    return this.requireSetsRepo().updateWeight(sessionId, exerciseEntryId, setId, weightKg);
  }
  updateSetCompletion(sessionId: string, exerciseEntryId: string, setId: string, completed: boolean) {
    return this.requireSetsRepo().updateCompletion(sessionId, exerciseEntryId, setId, completed);
  }
  deleteExerciseSet(sessionId: string, exerciseEntryId: string, setId: string) {
    return this.requireSetsRepo().deleteSet(sessionId, exerciseEntryId, setId);
  }
}
