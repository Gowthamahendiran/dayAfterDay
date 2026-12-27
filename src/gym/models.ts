import type { Timestamp } from 'firebase/firestore';

export type Weekday = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type LoadType = 'weighted' | 'bodyweight';
export type SessionStatus = 'in_progress' | 'completed' | 'cancelled';

export interface ExerciseTarget {
  entryId: string;
  exerciseId: string;
  nameSnapshot: string;
  loadType: LoadType;
  targetSets: number;
  targetReps: number;
  targetWeightKg: number | null;
}
export interface WorkoutPlan {
  userId: string;
  name: string;
  category: string;
  exercises: ExerciseTarget[];
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  deactivatedAt: Timestamp | null;
}
export interface WorkoutSchedule {
  userId: string;
  planId: string;
  weekday: Weekday;
  timezone: string;
  startDate: string;
  endDate: string | null;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
export interface CompletedSet {
  setNumber: number;
  reps: number;
  weightKg: number | null;
  completed: boolean;
  completedAt: Timestamp | null;
}
export interface SessionExercise extends ExerciseTarget {
  completedSets: CompletedSet[];
}
export interface WorkoutSession {
  userId: string;
  planId: string | null;
  scheduleId: string | null;
  planNameSnapshot: string;
  categorySnapshot: string;
  workoutDate: string;
  timezone: string;
  status: SessionStatus;
  startedAt: Timestamp;
  completedAt: Timestamp | null;
  exercises: SessionExercise[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
export type DocumentRecord<T> = T & { id: string };
