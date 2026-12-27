import type { Timestamp } from 'firebase/firestore';
import type { LoadType, SessionStatus } from './models';

// Storage shapes for the proposed nested session representation.
export interface SessionDocument {
  userId: string;
  planId: string | null;
  scheduleId?: string | null;
  planNameSnapshot?: string;
  categorySnapshot?: string;
  timezone?: string;
  workoutDate: string;
  status: SessionStatus;
  startedAt: Timestamp;
  completedAt: Timestamp | null;
}
export interface ExerciseDocument {
  userId: string;
  exerciseId: string;
  nameSnapshot: string;
  loadType: LoadType;
  targetSets: number;
  targetReps: number;
  targetWeightKg: number;
}
export interface SetDocument {
  userId: string;
  setNumber: number;
  reps: number;
  weightKg: number;
  completed: boolean;
  completedAt: Timestamp | null;
}
