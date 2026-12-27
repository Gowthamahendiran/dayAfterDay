import { onAuthStateChanged, type Auth } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { validateTargets } from './domain.ts';
import { validateExerciseInput, validateSetInput } from './inputValidation.ts';
import type { ExerciseTarget, LoadType, SessionStatus, Weekday } from './models';
import type { ExerciseDocument, SetDocument } from './nestedModels';

export type GymErrorCode =
  | 'unauthenticated'
  | 'not-found'
  | 'invalid-input'
  | 'permission-denied'
  | 'network-error'
  | 'unexpected';

export class GymFirestoreError extends Error {
  readonly code: GymErrorCode;
  readonly cause?: unknown;

  constructor(code: GymErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'GymFirestoreError';
    this.code = code;
    this.cause = cause;
  }
}

export function mapFirestoreError(error: unknown, context: string): GymFirestoreError {
  if (error instanceof GymFirestoreError) {
    return error;
  }

  const errObj = error as { code?: unknown; message?: unknown } | null;
  const rawCode = typeof errObj?.code === 'string' ? errObj.code : '';
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : String(error);

  if (rawCode === 'unauthenticated') {
    return new GymFirestoreError('unauthenticated', `${context}: User is not authenticated.`, error);
  }
  if (rawCode === 'permission-denied') {
    return new GymFirestoreError('permission-denied', `${context}: Missing or insufficient permissions.`, error);
  }
  if (rawCode === 'not-found') {
    return new GymFirestoreError('not-found', `${context}: Document not found.`, error);
  }
  if (
    rawCode === 'unavailable' ||
    rawCode === 'deadline-exceeded' ||
    rawCode === 'resource-exhausted' ||
    /network|offline|timeout/i.test(rawMessage)
  ) {
    return new GymFirestoreError('network-error', `${context}: Network error while communicating with Firestore.`, error);
  }
  if (rawCode === 'invalid-argument' || rawCode === 'failed-precondition') {
    return new GymFirestoreError('invalid-input', `${context}: ${rawMessage}`, error);
  }

  return new GymFirestoreError('unexpected', `${context}: ${rawMessage}`, error);
}

export function requireAuthenticatedUid(authInstance: Auth): string {
  const uid = authInstance.currentUser?.uid;
  if (!uid) {
    throw new GymFirestoreError(
      'unauthenticated',
      'User is not authenticated. Please sign in to continue.'
    );
  }
  return uid;
}

export function subscribeToGymAuthChanges(
  authInstance: Auth,
  onAuthChange: (uid: string | null) => void
): () => void {
  return onAuthStateChanged(authInstance, (user) => {
    onAuthChange(user ? user.uid : null);
  });
}

export function assertDocumentOwnership(
  ownerId: unknown,
  authUid: string,
  resourceLabel: string
): void {
  if (ownerId !== authUid) {
    throw new GymFirestoreError(
      'permission-denied',
      `Access denied: ${resourceLabel} does not belong to the authenticated user.`
    );
  }
}

export function assertNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new GymFirestoreError('invalid-input', `${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

export function assertLoadType(value: unknown): LoadType {
  if (value !== 'weighted' && value !== 'bodyweight') {
    throw new GymFirestoreError('invalid-input', 'loadType must be "weighted" or "bodyweight".');
  }
  return value;
}

const VALID_WEEKDAYS: readonly Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function assertWeekday(value: unknown): Weekday {
  if (typeof value !== 'string' || !VALID_WEEKDAYS.includes(value as Weekday)) {
    throw new GymFirestoreError(
      'invalid-input',
      'weekday must be one of MON, TUE, WED, THU, FRI, SAT, SUN.'
    );
  }
  return value as Weekday;
}

export function assertSessionStatus(value: unknown): SessionStatus {
  if (value !== 'in_progress' && value !== 'completed' && value !== 'cancelled') {
    throw new GymFirestoreError(
      'invalid-input',
      'status must be "in_progress", "completed", or "cancelled".'
    );
  }
  return value;
}

export function validateExerciseDocumentFields(
  input: Pick<
    ExerciseDocument,
    'exerciseId' | 'nameSnapshot' | 'loadType' | 'targetSets' | 'targetReps' | 'targetWeightKg'
  >
): void {
  assertNonEmptyString(input.exerciseId, 'exerciseId');
  assertNonEmptyString(input.nameSnapshot, 'nameSnapshot');
  assertLoadType(input.loadType);

  const errors = validateExerciseInput({
    targetSets: input.targetSets,
    targetReps: input.targetReps,
    targetWeightKg: input.targetWeightKg,
  });
  if (errors.length > 0) {
    throw new GymFirestoreError('invalid-input', errors.join(' '));
  }
}

export function validateSetDocumentFields(
  input: Pick<SetDocument, 'setNumber' | 'reps' | 'weightKg' | 'completed' | 'completedAt'>
): void {
  const errors = validateSetInput({
    setNumber: input.setNumber,
    reps: input.reps,
    weightKg: input.weightKg,
    completed: input.completed,
    completedAt: input.completedAt,
  });
  if (errors.length > 0) {
    throw new GymFirestoreError('invalid-input', errors.join(' '));
  }
}

export function validatePlanExercises(exercises: ExerciseTarget[]): void {
  const domainErrors = validateTargets(exercises);
  if (domainErrors.length > 0) {
    throw new GymFirestoreError('invalid-input', domainErrors.join(' '));
  }
  for (const item of exercises) {
    const targetWeightKg =
      item.loadType === 'bodyweight' && item.targetWeightKg === null ? 0 : item.targetWeightKg;
    const errors = validateExerciseInput({
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      targetWeightKg,
    });
    if (errors.length > 0) {
      throw new GymFirestoreError('invalid-input', errors.join(' '));
    }
  }
}

export function currentFirestoreTimestamp(): Timestamp {
  return Timestamp.now();
}
