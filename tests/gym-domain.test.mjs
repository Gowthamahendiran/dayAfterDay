import test from 'node:test';
import assert from 'node:assert/strict';
import { isCalendarDate, localWorkoutDate, mondayOfWeek, completedStatistics, reconcileSessionTargets, sessionTargetsMatch } from '../src/gym/domain.ts';

test('calendar dates reject invalid days', () => {
  assert.equal(isCalendarDate('2024-02-29'), true);
  assert.equal(isCalendarDate('2025-02-29'), false);
});
test('local dates and week boundaries use calendar dates', () => {
  assert.equal(localWorkoutDate(new Date('2026-12-27T20:00:00Z'), 'Asia/Kolkata'), '2026-12-28');
  assert.equal(mondayOfWeek('2026-12-27'), '2026-12-21');
});
test('empty history has no completed statistics', () => {
  assert.deepEqual(completedStatistics([]), { sessionCount: 0, volumeKg: 0, maxWeightKg: 0, dates: [] });
});

test('updated targets add exercises and preserve completed sets', () => {
  const first = { entryId: 'a', exerciseId: 'a', nameSnapshot: 'Squat', loadType: 'weighted',
    targetSets: 2, targetReps: 8, targetWeightKg: 50 };
  const second = { ...first, entryId: 'b', exerciseId: 'b', nameSnapshot: 'Lunge' };
  const recorded = { setNumber: 1, reps: 7, weightKg: 45, completed: true, completedAt: { stamp: 1 } };
  const current = [{ ...first, completedSets: [recorded] }];
  const targets = [{ ...first, targetReps: 10 }, second];
  const updated = reconcileSessionTargets(targets, current);
  assert.equal(sessionTargetsMatch(targets, current), false);
  assert.equal(sessionTargetsMatch(targets, updated), true);
  assert.deepEqual(updated[0].completedSets[0], recorded);
  assert.equal(updated[0].completedSets[1].reps, 10);
  assert.equal(updated[1].completedSets.length, 2);
  assert.equal(current[0].completedSets.length, 1);
});

test('removing an exercise retains its recorded sets', () => {
  const exercise = { entryId: 'a', exerciseId: 'a', nameSnapshot: 'Squat', loadType: 'weighted',
    targetSets: 2, targetReps: 8, targetWeightKg: 50,
    completedSets: [{ setNumber: 1, reps: 8, weightKg: 50, completed: true, completedAt: { stamp: 1 } }] };
  assert.deepEqual(reconcileSessionTargets([], [exercise]), [exercise]);
});
