import test from 'node:test';
import assert from 'node:assert/strict';
import { movePlanExercise } from '../src/gym/planSelection.ts';

test('moves exercises in either direction without mutating the original', () => {
  const original = ['press', 'squat', 'row'];
  assert.deepEqual(movePlanExercise(original, 1, -1), ['squat', 'press', 'row']);
  assert.deepEqual(movePlanExercise(original, 1, 1), ['press', 'row', 'squat']);
  assert.deepEqual(original, ['press', 'squat', 'row']);
});

test('keeps the order when moving beyond either end', () => {
  const items = ['press', 'row'];
  assert.deepEqual(movePlanExercise(items, 0, -1), items);
  assert.deepEqual(movePlanExercise(items, 1, 1), items);
  assert.deepEqual(movePlanExercise(items, -1, 1), items);
});
