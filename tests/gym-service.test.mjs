import test from 'node:test';
import assert from 'node:assert/strict';
import { GymService } from '../src/gym/services.ts';

test('history validates ranges before calling the repository', () => {
  let calls = 0;
  const service = new GymService({
    sessions: { history: () => { calls++; return Promise.resolve({ records: [], nextCursor: null }); } },
  });
  assert.throws(() => service.history('2026-02-30', '2026-03-01'));
  assert.throws(() => service.history('2026-01-01', '2026-01-31', 101));
  assert.equal(calls, 0);
  return service.history('2026-01-01', '2026-01-31').then(result => {
    assert.deepEqual(result, { records: [], nextCursor: null });
    assert.equal(calls, 1);
  });
});

test('renaming a plan sends only the trimmed name to the repository', async () => {
  const calls = [];
  const service = new GymService({ plans: { rename: async (...args) => { calls.push(args); } } });
  assert.throws(() => service.renamePlan('plan-1', '   '));
  await service.renamePlan('plan-1', '  Legs + Cardio  ');
  assert.deepEqual(calls, [['plan-1', 'Legs + Cardio']]);
});

test('plan edits refresh in-progress sessions and leave completed sessions alone', async () => {
  const target = { entryId: 'a', exerciseId: 'a', nameSnapshot: 'Squat', loadType: 'weighted',
    targetSets: 2, targetReps: 8, targetWeightKg: 50 };
  const added = { ...target, entryId: 'b', exerciseId: 'b', nameSnapshot: 'Lunge' };
  const writes = [];
  const service = new GymService({
    plans: { update: async () => {} },
    sessions: {
      forPlan: async () => [
        { id: 'live', status: 'in_progress', exercises: [{ ...target, completedSets: [] }] },
        { id: 'past', status: 'completed', exercises: [{ ...target, completedSets: [] }] },
      ],
      updateInProgress: async (id, changes) => writes.push({ id, changes }),
    },
  });
  await service.updatePlan('p', { name: 'Legs', category: 'Legs', exercises: [target, added] });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].id, 'live');
  assert.equal(writes[0].changes.exercises[1].nameSnapshot, 'Lunge');
});

test('starting a workout uses the latest plan instead of a stale draft', async () => {
  const target = { entryId: 'a', exerciseId: 'a', nameSnapshot: 'Squat', loadType: 'weighted',
    targetSets: 2, targetReps: 8, targetWeightKg: 50 };
  let saved;
  const service = new GymService({
    plans: { get: async () => ({ isActive: true, name: 'Legs', category: 'Legs', exercises: [target] }) },
    sessions: { forScheduleDate: async () => [], create: async session => { saved = session; return 's'; } },
  });
  await service.startScheduledSession('schedule', '2026-12-01', { planId: 'p', exercises: [] });
  assert.equal(saved.exercises[0].nameSnapshot, 'Squat');
  assert.equal(saved.planNameSnapshot, 'Legs');
});
