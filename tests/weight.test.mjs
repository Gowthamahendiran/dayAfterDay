import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWeightHistory, filterWeightHistory, isValidWeight, isWeightDate, weightCollectionPath, weightDocumentPath, weightRange, weightWrite } from '../src/services/weightDomain.ts';
import { planWeightMigration } from '../scripts/weight-migration-plan.mjs';

test('daily document paths are stable and scoped to the supplied user', () => {
  assert.deepEqual(weightCollectionPath(), ['weight_tracker']);
  assert.deepEqual(weightDocumentPath('alice', '2026-12-01'), ['weight_tracker', 'alice_2026-12-01']);
  assert.notDeepEqual(weightDocumentPath('alice', '2026-12-01'), weightDocumentPath('bob', '2026-12-01'));
});

test('validates calendar dates and exclusive weight limits', () => {
  assert.equal(isWeightDate('2024-02-29'), true);
  for (const date of ['2025-02-29', '2026-13-01', '2026-1-01', '0000-01-01']) assert.equal(isWeightDate(date), false);
  for (const weight of [0, -1, 500, Infinity, NaN, '98']) assert.equal(isValidWeight(weight), false);
  assert.equal(isValidWeight(98.25), true);
});

test('creation sets both timestamps and update leaves creation timestamp untouched', () => {
  let sequence = 0;
  const timestamp = () => ++sequence;
  assert.deepEqual(weightWrite('2026-12-01', 98.25, false, timestamp),
    { date: '2026-12-01', weight: 98.25, unit: 'kg', updatedAt: 1, createdAt: 2 });
  assert.deepEqual(weightWrite('2026-12-01', 97, true, timestamp),
    { date: '2026-12-01', weight: 97, unit: 'kg', updatedAt: 3 });
  assert.throws(() => weightWrite('2026-02-30', 98, false, timestamp));
  assert.throws(() => weightWrite('2026-12-01', 500, false, timestamp));
});

test('history is newest first with changes against previous recorded date', () => {
  const records = [
    { date: '2026-12-01', weight: 98.25, unit: 'kg' },
    { date: '2026-12-03', weight: 97.5, unit: 'kg' },
  ];
  const history = computeWeightHistory(records);
  assert.equal(history[0].date, '2026-12-03');
  assert.equal(history[0].change, -0.75);
  assert.equal(history[0].trend, 'down');
  assert.equal(history[1].trend, 'initial');
  assert.equal(records[0].date, '2026-12-01');
});

test('history windows include today and cross month boundaries', () => {
  const today = new Date(2026, 11, 3, 12);
  assert.deepEqual(weightRange(7, today), { start: '2026-11-27', end: '2026-12-03' });
  assert.deepEqual(weightRange(30, today), { start: '2026-11-04', end: '2026-12-03' });
});

test('history filtering includes window boundaries and excludes future dates', () => {
  const records = ['2026-11-04', '2026-11-26', '2026-11-27', '2026-12-03', '2026-12-04']
    .map(date => ({ userId: 'u', date, weight: 98, unit: 'kg' }));
  const today = new Date(2026, 11, 3, 12);
  assert.equal(filterWeightHistory(records, 'week', today).length, 2);
  assert.equal(filterWeightHistory(records, 'month', today).length, 4);
  assert.equal(filterWeightHistory(records, 'all', today).length, 5);
});

test('migration preserves timestamps, normalizes legacy units and skips conflicts', () => {
  const createdAt = { stamp: 1 }, updatedAt = { stamp: 2 };
  const base = { userId: 'u', weight: 98.25, createdAt, updatedAt };
  const documents = [
    { id: '2026-12-01', source: 'subcollection', data: { ...base, date: '2026-12-01' } },
    { id: 'b', source: 'root', data: { ...base, date: '2026-12-02' } },
    { id: '2026-12-02', source: 'subcollection', data: { ...base, date: '2026-12-02' } },
    { id: 'd', source: 'root', data: { ...base, date: '2026-12-03', userId: 'other' } },
    { id: 'e', source: 'root', data: { ...base, date: '2026-12-04', updatedAt: null } },
    { id: 'u_2026-12-05', source: 'root', data: { ...base, date: '2026-12-05' } },
    { id: '2026-12-05', source: 'subcollection', data: { ...base, date: '2026-12-05' } },
  ];
  const result = planWeightMigration(documents, 'u', value => !!value?.stamp);
  assert.deepEqual(result.candidates, [{ id: 'subcollection/2026-12-01', data: {
    userId: 'u', date: '2026-12-01', weight: 98.25, unit: 'kg', createdAt, updatedAt,
  } }]);
  assert.deepEqual(result.normalize, [{ id: 'u_2026-12-05', date: '2026-12-05' }]);
  assert.equal(result.skipped.length, 5);
  assert.equal(documents[0].data.unit, undefined);
});
