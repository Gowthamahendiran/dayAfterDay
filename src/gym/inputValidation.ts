import { Timestamp } from 'firebase/firestore';

const integerInRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const numberInRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function validateExerciseInput(input: {
  targetSets?: unknown; targetReps?: unknown; targetWeightKg?: unknown;
} | null | undefined): string[] {
  input ??= {};
  const errors: string[] = [];
  if (!integerInRange(input.targetSets, 1, 30)) errors.push('targetSets must be an integer from 1 to 30.');
  if (!integerInRange(input.targetReps, 1, 500)) errors.push('targetReps must be an integer from 1 to 500.');
  if (!numberInRange(input.targetWeightKg, 0, 500)) errors.push('targetWeightKg must be a number from 0 to 500.');
  return errors;
}
export function validateSetInput(input: {
  setNumber?: unknown; reps?: unknown; weightKg?: unknown; completed?: unknown; completedAt?: unknown;
} | null | undefined): string[] {
  input ??= {};
  const errors: string[] = [];
  if (!integerInRange(input.setNumber, 1, 30)) errors.push('setNumber must be an integer from 1 to 30.');
  if (!integerInRange(input.reps, 0, 500)) errors.push('reps must be an integer from 0 to 500.');
  if (!numberInRange(input.weightKg, 0, 500)) errors.push('weightKg must be a number from 0 to 500.');
  if (typeof input.completed !== 'boolean') errors.push('completed must be a boolean.');
  if (input.completed === true && !(input.completedAt instanceof Timestamp))
    errors.push('A completed set requires a Firestore Timestamp.');
  if (input.completed === false && input.completedAt !== null)
    errors.push('An unchecked set requires completedAt to be null.');
  return errors;
}
