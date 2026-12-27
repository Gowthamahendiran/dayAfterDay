import assert from 'node:assert/strict';
import test from 'node:test';
import type { Auth } from 'firebase/auth';
import { Timestamp, type Firestore } from 'firebase/firestore';
import {
  EXERCISE_SETS_SUBCOLLECTION,
  SESSION_EXERCISES_SUBCOLLECTION,
  WORKOUT_PLANS_COLLECTION,
  WORKOUT_SCHEDULES_COLLECTION,
  WORKOUT_SESSIONS_COLLECTION,
  createFirestoreGymRepositories,
  type FirestoreOps,
} from '../firestoreRepositories.ts';
import { GymFirestoreError } from '../firestoreHelpers.ts';
import { GymService } from '../services.ts';

interface MockDoc {
  id: string;
  path: string;
  data: Record<string, unknown>;
}

interface Filter {
  field: string;
  op: string;
  value: unknown;
}

class InMemoryFirestore {
  readonly store = new Map<string, Record<string, unknown>>();
  private autoIdCounter = 0;
  injectedError: { code: string; message: string } | null = null;

  nextId(): string {
    this.autoIdCounter += 1;
    return `doc_${this.autoIdCounter}`;
  }

  private maybeThrow() {
    if (this.injectedError) {
      const err = new Error(this.injectedError.message) as Error & { code: string };
      err.code = this.injectedError.code;
      throw err;
    }
  }

  createOps(): FirestoreOps {
    const self = this;

    const makeDocRef = (path: string) => {
      const parts = path.split('/');
      return { id: parts[parts.length - 1], path } as unknown as ReturnType<FirestoreOps['doc']>;
    };

    const makeColRef = (path: string) =>
      ({ path, type: 'collection' }) as unknown as ReturnType<FirestoreOps['collection']>;

    const applyQuery = (qObj: { path: string; filters: Filter[]; orderByField?: string; orderDir?: string; limitCount?: number; startAfterId?: string }): MockDoc[] => {
      self.maybeThrow();
      const prefix = `${qObj.path}/`;
      const depth = qObj.path.split('/').length + 1;
      let results: MockDoc[] = [];

      for (const [docPath, data] of self.store.entries()) {
        if (!docPath.startsWith(prefix)) continue;
        const parts = docPath.split('/');
        if (parts.length !== depth) continue;
        results.push({ id: parts[parts.length - 1], path: docPath, data: { ...data } });
      }

      for (const f of qObj.filters) {
        results = results.filter((item) => {
          const val = item.data[f.field];
          if (f.op === '==') return val === f.value;
          if (f.op === '>=') return String(val) >= String(f.value);
          if (f.op === '<=') return String(val) <= String(f.value);
          return true;
        });
      }

      if (qObj.orderByField) {
        const field = qObj.orderByField;
        const dir = qObj.orderDir === 'desc' ? -1 : 1;
        results.sort((a, b) => String(a.data[field]).localeCompare(String(b.data[field])) * dir);
      }

      if (qObj.startAfterId) {
        const idx = results.findIndex((r) => r.id === qObj.startAfterId);
        if (idx >= 0) {
          results = results.slice(idx + 1);
        }
      }

      if (typeof qObj.limitCount === 'number') {
        results = results.slice(0, qObj.limitCount);
      }

      return results;
    };

    return {
      collection: (_db, path, ...segments) => makeColRef([path, ...segments].join('/')),
      doc: ((first: unknown, ...rest: string[]) => {
        const base = (first as { path?: string }).path;
        if (!base) {
          return makeDocRef(rest.join('/'));
        }
        const id = rest.length > 0 && rest[0] ? rest[0] : self.nextId();
        return makeDocRef(`${base}/${id}`);
      }) as FirestoreOps['doc'],
      getDoc: async (ref) => {
        self.maybeThrow();
        const path = (ref as unknown as { path: string }).path;
        const data = self.store.get(path);
        return {
          id: ref.id,
          exists: () => data !== undefined,
          data: () => (data ? { ...data } : undefined),
        } as unknown as Awaited<ReturnType<FirestoreOps['getDoc']>>;
      },
      getDocs: async (q) => {
        const qObj = q as unknown as {
          path: string;
          filters?: Filter[];
          orderByField?: string;
          orderDir?: string;
          limitCount?: number;
          startAfterId?: string;
        };
        const docs = applyQuery({
          path: qObj.path,
          filters: qObj.filters ?? [],
          orderByField: qObj.orderByField,
          orderDir: qObj.orderDir,
          limitCount: qObj.limitCount,
          startAfterId: qObj.startAfterId,
        });
        return {
          docs: docs.map((d) => ({
            id: d.id,
            ref: makeDocRef(d.path),
            exists: () => true,
            data: () => ({ ...d.data }),
          })),
        } as unknown as Awaited<ReturnType<FirestoreOps['getDocs']>>;
      },
      setDoc: async (ref, data) => {
        self.maybeThrow();
        const path = (ref as unknown as { path: string }).path;
        self.store.set(path, { ...data });
      },
      updateDoc: async (ref, data) => {
        self.maybeThrow();
        const path = (ref as unknown as { path: string }).path;
        const existing = self.store.get(path);
        if (!existing) {
          const err = new Error('No document to update') as Error & { code: string };
          err.code = 'not-found';
          throw err;
        }
        self.store.set(path, { ...existing, ...data });
      },
      deleteDoc: async (ref) => {
        self.maybeThrow();
        const path = (ref as unknown as { path: string }).path;
        self.store.delete(path);
      },
      query: (q, ...constraints) => {
        const base = q as unknown as { path: string; filters?: Filter[] };
        const state: {
          path: string;
          filters: Filter[];
          orderByField?: string;
          orderDir?: string;
          limitCount?: number;
          startAfterId?: string;
        } = {
          path: base.path,
          filters: [...(base.filters ?? [])],
        };
        for (const c of constraints as unknown as {
          _type: string;
          field?: string;
          op?: string;
          value?: unknown;
          dir?: string;
          limit?: number;
          snap?: { id: string };
        }[]) {
          if (c._type === 'where' && c.field && c.op) {
            state.filters.push({ field: c.field, op: c.op, value: c.value });
          } else if (c._type === 'orderBy' && c.field) {
            state.orderByField = c.field;
            state.orderDir = c.dir ?? 'asc';
          } else if (c._type === 'limit' && typeof c.limit === 'number') {
            state.limitCount = c.limit;
          } else if (c._type === 'startAfter' && c.snap) {
            state.startAfterId = c.snap.id;
          }
        }
        return state as unknown as ReturnType<FirestoreOps['query']>;
      },
      where: ((field: string, op: string, value: unknown) => ({
        _type: 'where',
        field,
        op,
        value,
      })) as unknown as FirestoreOps['where'],
      orderBy: ((field: string, dir?: string) => ({
        _type: 'orderBy',
        field,
        dir,
      })) as unknown as FirestoreOps['orderBy'],
      limit: ((n: number) => ({ _type: 'limit', limit: n })) as unknown as FirestoreOps['limit'],
      startAfter: ((snap: { id: string }) => ({
        _type: 'startAfter',
        snap,
      })) as unknown as FirestoreOps['startAfter'],
      writeBatch: () => {
        const opsList: (() => void)[] = [];
        return {
          set: (ref: unknown, data: Record<string, unknown>) => {
            const path = (ref as { path: string }).path;
            opsList.push(() => self.store.set(path, { ...data }));
          },
          update: (ref: unknown, data: Record<string, unknown>) => {
            const path = (ref as { path: string }).path;
            opsList.push(() => {
              const existing = self.store.get(path) ?? {};
              self.store.set(path, { ...existing, ...data });
            });
          },
          delete: (ref: unknown) => {
            const path = (ref as { path: string }).path;
            opsList.push(() => self.store.delete(path));
          },
          commit: async () => {
            self.maybeThrow();
            for (const fn of opsList) fn();
          },
        } as unknown as ReturnType<FirestoreOps['writeBatch']>;
      },
    };
  }
}

function createHarness(initialUid: string | null = 'user-1') {
  const mem = new InMemoryFirestore();
  const mockAuth = {
    currentUser: initialUid ? { uid: initialUid } : null,
  } as unknown as Auth;
  const mockDb = {} as Firestore;
  const ops = mem.createOps();
  const repos = createFirestoreGymRepositories({ db: mockDb, auth: mockAuth, ops });
  const service = new GymService(repos);

  return {
    mem,
    repos,
    service,
    setUid(uid: string | null) {
      (mockAuth as unknown as { currentUser: { uid: string } | null }).currentUser = uid
        ? { uid }
        : null;
    },
  };
}

test('WorkoutPlanRepository CRUD and user scoping', async () => {
  const { repos, mem, setUid } = createHarness('user-a');

  const planId = await repos.plans.create({
    name: 'Push Day',
    category: 'Strength',
    isActive: true,
    deactivatedAt: null,
    exercises: [
      {
        entryId: 'ex-1',
        exerciseId: 'bench-press',
        nameSnapshot: 'Bench Press',
        loadType: 'weighted',
        targetSets: 4,
        targetReps: 8,
        targetWeightKg: 80,
      },
    ],
  });

  const fetched = await repos.plans.get(planId);
  assert.ok(fetched);
  assert.equal(fetched.userId, 'user-a');
  assert.equal(fetched.name, 'Push Day');

  const active = await repos.plans.getActive();
  assert.equal(active.length, 1);

  await repos.plans.update(planId, {
    name: 'Heavy Push Day',
    category: 'Hypertrophy',
    exercises: fetched.exercises,
  });
  const updated = await repos.plans.get(planId);
  assert.equal(updated?.name, 'Heavy Push Day');

  // User B cannot read or list User A's plan
  setUid('user-b');
  assert.equal((await repos.plans.getActive()).length, 0);
  await assert.rejects(() => repos.plans.get(planId), (err: GymFirestoreError) => err.code === 'permission-denied');

  setUid('user-a');
  await repos.plans.deactivate(planId);
  assert.equal((await repos.plans.getActive()).length, 0);
  assert.equal((await repos.plans.getAll()).length, 1);

  await repos.plans.delete(planId);
  assert.equal(await repos.plans.get(planId), null);
  assert.equal(mem.store.has(`${WORKOUT_PLANS_COLLECTION}/${planId}`), false);
});

test('WorkoutScheduleRepository CRUD', async () => {
  const { repos, mem } = createHarness('user-a');

  const scheduleId = await repos.schedules.create({
    planId: 'plan-1',
    weekday: 'MON',
    timezone: 'UTC',
    startDate: '2026-01-01',
    endDate: null,
    isActive: true,
  });

  const fetched = await repos.schedules.get(scheduleId);
  assert.ok(fetched);
  assert.equal(fetched.weekday, 'MON');
  assert.equal((await repos.schedules.forWeekday('MON')).length, 1);
  assert.equal((await repos.schedules.forPlan('plan-1')).length, 1);

  await repos.schedules.update(scheduleId, {
    weekday: 'WED',
    timezone: 'America/New_York',
    startDate: '2026-01-05',
    endDate: '2026-06-01',
  });
  assert.equal((await repos.schedules.forWeekday('WED')).length, 1);
  assert.equal((await repos.schedules.forWeekday('MON')).length, 0);

  await repos.schedules.deactivate(scheduleId);
  assert.equal((await repos.schedules.forWeekday('WED')).length, 0);
  assert.equal((await repos.schedules.getAll()).length, 1);

  await repos.schedules.delete(scheduleId);
  assert.equal(mem.store.has(`${WORKOUT_SCHEDULES_COLLECTION}/${scheduleId}`), false);
});

test('WorkoutSession stores exercises and sets as individual nested documents (no arrays)', async () => {
  const { repos, mem } = createHarness('user-a');
  const startedAt = Timestamp.now();

  const sessionId = await repos.sessions.create({
    planId: 'plan-1',
    scheduleId: 'sched-1',
    planNameSnapshot: 'Push',
    categorySnapshot: 'Strength',
    workoutDate: '2026-02-10',
    timezone: 'UTC',
    status: 'in_progress',
    startedAt,
    completedAt: null,
    exercises: [
      {
        entryId: 'entry-1',
        exerciseId: 'squat',
        nameSnapshot: 'Barbell Squat',
        loadType: 'weighted',
        targetSets: 3,
        targetReps: 5,
        targetWeightKg: 100,
        completedSets: [
          { setNumber: 1, reps: 5, weightKg: 100, completed: true, completedAt: startedAt },
        ],
      },
    ],
  });

  // Verify exact hasOnly() fields on workoutSessions/{sessionId}
  const rawSession = mem.store.get(`${WORKOUT_SESSIONS_COLLECTION}/${sessionId}`);
  assert.ok(rawSession);
  assert.deepEqual(Object.keys(rawSession).sort(), [
    'completedAt',
    'planId',
    'startedAt',
    'status',
    'userId',
    'workoutDate',
  ]);
  assert.equal('exercises' in rawSession, false);

  // Verify individual exercise document
  const rawExercise = mem.store.get(
    `${WORKOUT_SESSIONS_COLLECTION}/${sessionId}/${SESSION_EXERCISES_SUBCOLLECTION}/entry-1`
  );
  assert.ok(rawExercise);
  assert.deepEqual(Object.keys(rawExercise).sort(), [
    'exerciseId',
    'loadType',
    'nameSnapshot',
    'targetReps',
    'targetSets',
    'targetWeightKg',
    'userId',
  ]);

  // Verify individual set document
  const sets = await repos.sets.getSets(sessionId, 'entry-1');
  assert.equal(sets.length, 1);
  const rawSet = mem.store.get(
    `${WORKOUT_SESSIONS_COLLECTION}/${sessionId}/${SESSION_EXERCISES_SUBCOLLECTION}/entry-1/${EXERCISE_SETS_SUBCOLLECTION}/${sets[0].id}`
  );
  assert.ok(rawSet);
  assert.deepEqual(Object.keys(rawSet).sort(), [
    'completed',
    'completedAt',
    'reps',
    'setNumber',
    'userId',
    'weightKg',
  ]);

  const hydrated = await repos.sessions.get(sessionId);
  assert.ok(hydrated);
  assert.equal(hydrated.exercises.length, 1);
  assert.equal(hydrated.exercises[0].nameSnapshot, 'Barbell Squat');
  assert.equal(hydrated.exercises[0].completedSets.length, 1);
});

test('SessionExerciseRepository & ExerciseSetRepository CRUD + completion timestamps', async () => {
  const { repos } = createHarness('user-a');
  const sessionId = await repos.sessions.create({
    planId: null,
    scheduleId: null,
    planNameSnapshot: '',
    categorySnapshot: '',
    workoutDate: '2026-02-11',
    timezone: 'UTC',
    status: 'in_progress',
    startedAt: Timestamp.now(),
    completedAt: null,
    exercises: [],
  });

  const entryId = await repos.exercises.addExercise(sessionId, {
    exerciseId: 'deadlift',
    nameSnapshot: 'Deadlift',
    loadType: 'weighted',
    targetSets: 3,
    targetReps: 5,
    targetWeightKg: 140,
  });

  await repos.exercises.updateExercise(sessionId, entryId, { targetReps: 6, targetWeightKg: 145 });
  const exercises = await repos.exercises.getExercises(sessionId);
  assert.equal(exercises.length, 1);
  assert.equal(exercises[0].targetReps, 6);
  assert.equal(exercises[0].targetWeightKg, 145);

  const setId = await repos.sets.createSet(sessionId, entryId, {
    setNumber: 1,
    reps: 5,
    weightKg: 140,
    completed: false,
    completedAt: null,
  });

  await repos.sets.updateReps(sessionId, entryId, setId, 6);
  await repos.sets.updateWeight(sessionId, entryId, setId, 145);
  await repos.sets.updateCompletion(sessionId, entryId, setId, true);

  let sets = await repos.sets.getSets(sessionId, entryId);
  assert.equal(sets[0].reps, 6);
  assert.equal(sets[0].weightKg, 145);
  assert.equal(sets[0].completed, true);
  assert.ok(sets[0].completedAt instanceof Timestamp);

  // Unchecking resets completedAt to null
  await repos.sets.updateCompletion(sessionId, entryId, setId, false);
  sets = await repos.sets.getSets(sessionId, entryId);
  assert.equal(sets[0].completed, false);
  assert.equal(sets[0].completedAt, null);

  await repos.sets.deleteSet(sessionId, entryId, setId);
  assert.equal((await repos.sets.getSets(sessionId, entryId)).length, 0);

  await repos.exercises.removeExercise(sessionId, entryId);
  assert.equal((await repos.exercises.getExercises(sessionId)).length, 0);

  await repos.sessions.complete(sessionId);
  const completedSession = await repos.sessions.get(sessionId);
  assert.equal(completedSession?.status, 'completed');
  assert.ok(completedSession?.completedAt instanceof Timestamp);

  await repos.sessions.delete(sessionId);
  assert.equal(await repos.sessions.get(sessionId), null);
});

test('Workout history pagination and completed sessions query', async () => {
  const { repos } = createHarness('user-a');
  const dates = ['2026-02-01', '2026-02-02', '2026-02-03'];
  for (const d of dates) {
    await repos.sessions.create({
      planId: 'p1',
      scheduleId: null,
      planNameSnapshot: '',
      categorySnapshot: '',
      workoutDate: d,
      timezone: 'UTC',
      status: 'completed',
      startedAt: Timestamp.now(),
      completedAt: Timestamp.now(),
      exercises: [],
    });
  }

  const page1 = await repos.sessions.history('2026-02-01', '2026-02-28', 2);
  assert.equal(page1.records.length, 2);
  assert.equal(page1.records[0].workoutDate, '2026-02-03');
  assert.ok(page1.nextCursor);

  const page2 = await repos.sessions.history('2026-02-01', '2026-02-28', 2, page1.nextCursor!);
  assert.equal(page2.records.length, 1);
  assert.equal(page2.records[0].workoutDate, '2026-02-01');
  assert.equal(page2.nextCursor, null);

  const completed = await repos.sessions.completed('2026-02-01', '2026-02-28');
  assert.equal(completed.length, 3);
});

test('Missing authentication, invalid inputs, missing parents, and Firestore errors', async () => {
  const { repos, mem, setUid } = createHarness(null);

  // Unauthenticated
  await assert.rejects(
    () => repos.plans.getActive(),
    (err: GymFirestoreError) => err.code === 'unauthenticated'
  );
  await assert.rejects(
    () => repos.exercises.getExercises('s1'),
    (err: GymFirestoreError) => err.code === 'unauthenticated'
  );
  await assert.rejects(
    () => repos.sets.getSets('s1', 'e1'),
    (err: GymFirestoreError) => err.code === 'unauthenticated'
  );

  setUid('user-a');

  // Missing parent documents
  await assert.rejects(
    () =>
      repos.exercises.addExercise('missing-session', {
        exerciseId: 'squat',
        nameSnapshot: 'Squat',
        loadType: 'weighted',
        targetSets: 3,
        targetReps: 5,
        targetWeightKg: 100,
      }),
    (err: GymFirestoreError) => err.code === 'not-found'
  );

  const sessionId = await repos.sessions.create({
    planId: null,
    scheduleId: null,
    planNameSnapshot: '',
    categorySnapshot: '',
    workoutDate: '2026-02-12',
    timezone: 'UTC',
    status: 'in_progress',
    startedAt: Timestamp.now(),
    completedAt: null,
    exercises: [],
  });

  await assert.rejects(
    () =>
      repos.sets.createSet(sessionId, 'missing-exercise', {
        setNumber: 1,
        reps: 5,
        weightKg: 50,
        completed: false,
        completedAt: null,
      }),
    (err: GymFirestoreError) => err.code === 'not-found'
  );

  const entryId = await repos.exercises.addExercise(sessionId, {
    exerciseId: 'ohp',
    nameSnapshot: 'Overhead Press',
    loadType: 'weighted',
    targetSets: 3,
    targetReps: 8,
    targetWeightKg: 50,
  });

  // Invalid exercise inputs
  await assert.rejects(
    () => repos.exercises.updateExercise(sessionId, entryId, { targetSets: 31 }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );
  await assert.rejects(
    () => repos.exercises.updateExercise(sessionId, entryId, { targetWeightKg: Number.NaN }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );

  // Invalid set inputs
  await assert.rejects(
    () =>
      repos.sets.createSet(sessionId, entryId, {
        setNumber: 0,
        reps: 10,
        weightKg: 50,
        completed: false,
        completedAt: null,
      }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );

  const setId = await repos.sets.createSet(sessionId, entryId, {
    setNumber: 1,
    reps: 8,
    weightKg: 50,
    completed: false,
    completedAt: null,
  });

  await assert.rejects(
    () => repos.sets.updateReps(sessionId, entryId, setId, 501),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );
  await assert.rejects(
    () => repos.sets.updateWeight(sessionId, entryId, setId, Number.POSITIVE_INFINITY),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );
  // No silent conversion of mismatched completed / completedAt or invalid weekday
  await assert.rejects(
    () =>
      repos.sets.createSet(sessionId, entryId, {
        setNumber: 2,
        reps: 8,
        weightKg: 50,
        completed: true,
        completedAt: null,
      }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );
  await assert.rejects(
    () =>
      repos.sets.createSet(sessionId, entryId, {
        setNumber: 2,
        reps: 8,
        weightKg: 50,
        completed: false,
        completedAt: Timestamp.now(),
      }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );
  await assert.rejects(
    () =>
      repos.schedules.create({
        planId: 'plan-1',
        weekday: 'INVALID' as unknown as 'MON',
        timezone: 'UTC',
        startDate: '2026-01-01',
        endDate: null,
        isActive: true,
      }),
    (err: GymFirestoreError) => err.code === 'invalid-input'
  );

  // Firestore error mapping
  mem.injectedError = { code: 'unavailable', message: 'Network offline' };
  await assert.rejects(
    () => repos.plans.getActive(),
    (err: GymFirestoreError) => err.code === 'network-error'
  );

  mem.injectedError = { code: 'permission-denied', message: 'Missing or insufficient permissions' };
  await assert.rejects(
    () => repos.plans.getActive(),
    (err: GymFirestoreError) => err.code === 'permission-denied'
  );
  mem.injectedError = null;
});

test('GymService end-to-end with Firestore adapters', async () => {
  const { service } = createHarness('user-a');

  const planId = await service.createPlan({
    name: 'Full Body',
    category: 'Strength',
    isActive: true,
    deactivatedAt: null,
    exercises: [
      {
        entryId: 'ex-1',
        exerciseId: 'pullup',
        nameSnapshot: 'Pull Up',
        loadType: 'bodyweight',
        targetSets: 3,
        targetReps: 10,
        targetWeightKg: null,
      },
    ],
  });

  const scheduleId = await service.createSchedule({
    planId,
    weekday: 'FRI',
    timezone: 'UTC',
    startDate: '2026-01-01',
    endDate: null,
    isActive: true,
  });

  const sessionId = await service.startScheduledSession(scheduleId, '2026-02-13', {
    planId,
    scheduleId,
    planNameSnapshot: 'Full Body',
    categorySnapshot: 'Strength',
    workoutDate: '2026-02-13',
    timezone: 'UTC',
    status: 'in_progress',
    startedAt: Timestamp.now(),
    completedAt: null,
    exercises: [
      {
        entryId: 'ex-1',
        exerciseId: 'pullup',
        nameSnapshot: 'Pull Up',
        loadType: 'bodyweight',
        targetSets: 3,
        targetReps: 10,
        targetWeightKg: null,
        completedSets: [],
      },
    ],
  });

  const setId = await service.createExerciseSet(sessionId, 'ex-1', {
    setNumber: 1,
    reps: 10,
    weightKg: 0,
    completed: false,
    completedAt: null,
  });
  await service.updateSetCompletion(sessionId, 'ex-1', setId, true);
  await service.completeSession(sessionId);

  const session = await service.getSession(sessionId);
  assert.equal(session?.status, 'completed');
  assert.equal(session?.exercises[0].completedSets[0].completed, true);
});
