import test from 'node:test';
import assert from 'node:assert/strict';
import { GymResourceCache } from '../src/gym/gymResourceCache.ts';

test('reuses loaded results and deduplicates concurrent requests', async () => {
  const cache = new GymResourceCache();
  let calls = 0;
  const load = async () => ++calls;
  const [a, b] = await Promise.all([
    cache.fetch('plans', ['plans'], load), cache.fetch('plans', ['plans'], load),
  ]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(await cache.fetch('plans', ['plans'], load), 1);
  assert.equal(calls, 1);
});

test('invalidates only matching topics and retains previous data while refreshing', async () => {
  const cache = new GymResourceCache();
  await cache.fetch('session:a', ['session:a'], async () => 1);
  await cache.fetch('session:b', ['session:b'], async () => 2);
  cache.invalidate(['session:a', 'sessions']);
  assert.equal(cache.snapshot('session:a').stale, true);
  assert.equal(cache.snapshot('session:a').data, 1);
  assert.equal(cache.snapshot('session:b').stale, false);
  assert.equal(await cache.fetch('session:a', ['session:a'], async () => 3), 3);
});

test('ignores responses that arrive after invalidation', async () => {
  const cache = new GymResourceCache();
  let finish;
  const old = cache.fetch('notes', ['notes'], () => new Promise(resolve => { finish = resolve; }));
  await Promise.resolve();
  cache.invalidate(['notes']);
  await cache.fetch('notes', ['notes'], async () => 'new');
  finish('old');
  await old;
  assert.equal(cache.snapshot('notes').data, 'new');
});

test('batches invalidation and flushes it after partial failure', async () => {
  const cache = new GymResourceCache();
  await cache.fetch('plans', ['plans'], async () => 1);
  await assert.rejects(cache.batch(async () => {
    cache.invalidate(['plans']);
    assert.equal(cache.snapshot('plans').stale, false);
    throw new Error('later operation failed');
  }));
  assert.equal(cache.snapshot('plans').stale, true);
});

test('failed loads can be retried explicitly', async () => {
  const cache = new GymResourceCache();
  await assert.rejects(cache.fetch('weight', ['weight'], async () => { throw new Error('offline'); }));
  assert.equal(cache.snapshot('weight').error, 'offline');
  cache.invalidateKey('weight');
  assert.equal(await cache.fetch('weight', ['weight'], async () => 5), 5);
});

test('plan edits can invalidate cached session details before returning to the queue', async () => {
  const cache = new GymResourceCache();
  await cache.fetch('log:a', ['session:a'], async () => 1);
  await cache.fetch('queue', ['plans', 'sessions'], async () => 2);
  await cache.batch(async () => {
    cache.invalidateSessionDetails();
    cache.invalidate(['plans', 'sessions']);
  });
  assert.equal(cache.snapshot('log:a').stale, true);
  assert.equal(cache.snapshot('queue').stale, true);
});
