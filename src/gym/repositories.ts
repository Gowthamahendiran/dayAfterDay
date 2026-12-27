import type { DocumentRecord, WorkoutPlan, WorkoutSchedule, WorkoutSession, Weekday, SessionStatus } from './models';
import type { ExerciseDocument, SetDocument } from './nestedModels';

export type NewGymRecord<T> = Omit<T, 'userId' | 'createdAt' | 'updatedAt'>;
export type PlanChanges = Pick<WorkoutPlan, 'name' | 'category' | 'exercises'>;
export type ScheduleChanges = Pick<WorkoutSchedule, 'weekday' | 'timezone' | 'startDate' | 'endDate'>;

export interface WorkoutPlanRepository {
  getActive(): Promise<DocumentRecord<WorkoutPlan>[]>;
  getAll(): Promise<DocumentRecord<WorkoutPlan>[]>;
  get(id: string): Promise<DocumentRecord<WorkoutPlan> | null>;
  create(plan: NewGymRecord<WorkoutPlan>): Promise<string>;
  update(id: string, changes: PlanChanges): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  deactivate(id: string): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface WorkoutScheduleRepository {
  get(id: string): Promise<DocumentRecord<WorkoutSchedule> | null>;
  getAll(): Promise<DocumentRecord<WorkoutSchedule>[]>;
  forWeekday(day: Weekday): Promise<DocumentRecord<WorkoutSchedule>[]>;
  forPlan(planId: string): Promise<DocumentRecord<WorkoutSchedule>[]>;
  create(schedule: NewGymRecord<WorkoutSchedule>): Promise<string>;
  update(id: string, changes: ScheduleChanges): Promise<void>;
  deactivate(id: string): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface WorkoutSessionRepository {
  get(id: string): Promise<DocumentRecord<WorkoutSession> | null>;
  history(from: string, through: string, limit: number, cursor?: string): Promise<{
    records: DocumentRecord<WorkoutSession>[]; nextCursor: string | null;
  }>;
  forPlan(planId: string): Promise<DocumentRecord<WorkoutSession>[]>;
  completed(from: string, through: string): Promise<DocumentRecord<WorkoutSession>[]>;
  forScheduleDate(scheduleId: string, date: string): Promise<DocumentRecord<WorkoutSession>[]>;
  create(session: NewGymRecord<WorkoutSession>): Promise<string>;
  updateInProgress(id: string, changes: Pick<WorkoutSession, 'exercises' | 'status' | 'completedAt'>): Promise<void>;
  updateStatus(id: string, status: SessionStatus): Promise<void>;
  complete(id: string): Promise<void>;
  delete(id: string): Promise<void>;
}

export type NewSessionExercise = Omit<ExerciseDocument, 'userId'>;
export type SessionExerciseChanges = Partial<Pick<
  ExerciseDocument,
  'exerciseId' | 'nameSnapshot' | 'loadType' | 'targetSets' | 'targetReps' | 'targetWeightKg'
>>;

export interface SessionExerciseRepository {
  addExercise(sessionId: string, exercise: NewSessionExercise, entryId?: string): Promise<string>;
  getExercises(sessionId: string): Promise<DocumentRecord<ExerciseDocument>[]>;
  updateExercise(sessionId: string, exerciseEntryId: string, changes: SessionExerciseChanges): Promise<void>;
  removeExercise(sessionId: string, exerciseEntryId: string): Promise<void>;
}

export type NewExerciseSet = Omit<SetDocument, 'userId'>;

export interface ExerciseSetRepository {
  createSet(sessionId: string, exerciseEntryId: string, set: NewExerciseSet): Promise<string>;
  getSets(sessionId: string, exerciseEntryId: string): Promise<DocumentRecord<SetDocument>[]>;
  updateReps(sessionId: string, exerciseEntryId: string, setId: string, reps: number): Promise<void>;
  updateWeight(sessionId: string, exerciseEntryId: string, setId: string, weightKg: number): Promise<void>;
  updateCompletion(sessionId: string, exerciseEntryId: string, setId: string, completed: boolean): Promise<void>;
  deleteSet(sessionId: string, exerciseEntryId: string, setId: string): Promise<void>;
}

export interface GymRepositories {
  plans: WorkoutPlanRepository;
  schedules: WorkoutScheduleRepository;
  sessions: WorkoutSessionRepository;
  exercises?: SessionExerciseRepository;
  sets?: ExerciseSetRepository;
}
