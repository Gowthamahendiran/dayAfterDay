import test from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase/firestore';
import { validateExerciseInput, validateSetInput } from '../src/gym/inputValidation.ts';

test('exercise bounds reject invalid and coerced values', () => {
  assert.deepEqual(validateExerciseInput({ targetSets: 1, targetReps: 500, targetWeightKg: 0 }), []);
  assert.equal(validateExerciseInput({ targetSets: '3', targetReps: 1.5, targetWeightKg: 501 }).length, 3);
  assert.equal(validateExerciseInput({}).length, 3);
});
test('set completion requires the matching timestamp state', () => {
  const values = { setNumber: 30, reps: 0, weightKg: 500 };
  assert.deepEqual(validateSetInput({ ...values, completed: false, completedAt: null }), []);
  assert.deepEqual(validateSetInput({ ...values, completed: true, completedAt: Timestamp.fromMillis(0) }), []);
  assert.equal(validateSetInput({ ...values, completed: true, completedAt: null }).length, 1);
  assert.equal(validateSetInput({ ...values, completed: false, completedAt: Timestamp.fromMillis(0) }).length, 1);
});
test('set bounds and missing fields are rejected', () => {
  assert.equal(validateSetInput({ setNumber: 0, reps: -1, weightKg: NaN, completed: 'true' }).length, 4);
  assert.equal(validateSetInput({}).length, 4);
  assert.equal(validateSetInput(null).length, 4);
  assert.equal(validateExerciseInput(undefined).length, 3);
});
