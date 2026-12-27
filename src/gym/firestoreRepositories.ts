import type { Auth } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit as firestoreLimit,
  orderBy,
  query,
  startAfter,
  updateDoc,
  setDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QueryConstraint,
  type QuerySnapshot,
  type WriteBatch,
} from 'firebase/firestore';
import { isCalendarDate } from './domain.ts';
import {
  assertDocumentOwnership,
  assertNonEmptyString,
  assertSessionStatus,
  assertWeekday,
  currentFirestoreTimestamp,
  GymFirestoreError,
  mapFirestoreError,
  requireAuthenticatedUid,
  validateExerciseDocumentFields,
  validatePlanExercises,
  validateSetDocumentFields,
} from './firestoreHelpers.ts';
import type {
  CompletedSet,
  DocumentRecord,
  SessionExercise,
  SessionStatus,
  Weekday,
  WorkoutPlan,
  WorkoutSchedule,
  WorkoutSession,
} from './models';
import type { ExerciseDocument, SessionDocument, SetDocument } from './nestedModels';
import type {
  ExerciseSetRepository,
  GymRepositories,
  NewExerciseSet,
  NewGymRecord,
  NewSessionExercise,
  PlanChanges,
  ScheduleChanges,
  SessionExerciseChanges,
  SessionExerciseRepository,
  WorkoutPlanRepository,
  WorkoutScheduleRepository,
  WorkoutSessionRepository,
} from './repositories';

export const WORKOUT_PLANS_COLLECTION = 'workoutPlans';
export const WORKOUT_SCHEDULES_COLLECTION = 'workoutSchedules';
export const WORKOUT_SESSIONS_COLLECTION = 'workoutSessions';
export const SESSION_EXERCISES_SUBCOLLECTION = 'exercises';
export const EXERCISE_SETS_SUBCOLLECTION = 'sets';

export interface FirestoreOps {
  collection: (db: Firestore, path: string, ...pathSegments: string[]) => CollectionReference<DocumentData>;
  doc: {
    (db: Firestore, path: string, ...pathSegments: string[]): DocumentReference<DocumentData>;
    (ref: CollectionReference<DocumentData>, path?: string): DocumentReference<DocumentData>;
  };
  getDoc: (ref: DocumentReference<DocumentData>) => Promise<DocumentSnapshot<DocumentData>>;
  getDocs: (q: Query<DocumentData>) => Promise<QuerySnapshot<DocumentData>>;
  setDoc: (ref: DocumentReference<DocumentData>, data: DocumentData) => Promise<void>;
  updateDoc: (ref: DocumentReference<DocumentData>, data: DocumentData) => Promise<void>;
  deleteDoc: (ref: DocumentReference<DocumentData>) => Promise<void>;
  query: (q: Query<DocumentData>, ...constraints: QueryConstraint[]) => Query<DocumentData>;
  where: typeof where;
  orderBy: typeof orderBy;
  limit: typeof firestoreLimit;
  startAfter: typeof startAfter;
  writeBatch: (db: Firestore) => WriteBatch;
}

const defaultFirestoreOps: FirestoreOps = {
  collection: (db, path, ...segments) => collection(db, path, ...segments),
  doc: ((first: Firestore | CollectionReference<DocumentData>, ...rest: string[]) => {
    if ('app' in first) {
      const [path, ...segments] = rest;
      return doc(first, path, ...segments);
    }
    const [path, ...segments] = rest;
    return path !== undefined ? doc(first, path, ...segments) : doc(first);
  }) as FirestoreOps['doc'],
  getDoc: (ref) => getDoc(ref),
  getDocs: (q) => getDocs(q),
  setDoc: (ref, data) => setDoc(ref, data),
  updateDoc: (ref, data) => updateDoc(ref, data),
  deleteDoc: (ref) => deleteDoc(ref),
  query: (q, ...constraints) => query(q, ...constraints),
  where,
  orderBy,
  limit: firestoreLimit,
  startAfter,
  writeBatch: (db) => writeBatch(db),
};

export interface FirestoreAdapterDeps {
  db?: Firestore;
  auth?: Auth;
  ops?: FirestoreOps;
}

function resolveFirebaseDefaults(): { db: Firestore; auth: Auth } {
  // Lazy require avoids loading React Native Firebase persistence in pure Node test runs.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../config/firebase') as { db: Firestore; auth: Auth };
}

function resolveDeps(deps: FirestoreAdapterDeps): { db: Firestore; auth: Auth; ops: FirestoreOps } {
  const defaults = !deps.db || !deps.auth ? resolveFirebaseDefaults() : null;
  return {
    db: deps.db ?? defaults!.db,
    auth: deps.auth ?? defaults!.auth,
    ops: deps.ops ?? defaultFirestoreOps,
  };
}

function validateScheduleDates(startDate: string, endDate: string | null): void {
  if (!isCalendarDate(startDate)) {
    throw new GymFirestoreError('invalid-input', 'startDate must be a valid YYYY-MM-DD date.');
  }
  if (endDate !== null && (!isCalendarDate(endDate) || endDate < startDate)) {
    throw new GymFirestoreError('invalid-input', 'endDate must be null or a valid date >= startDate.');
  }
}

function normalizeExerciseTargetWeight(loadType: 'weighted' | 'bodyweight', targetWeightKg: number | null): number {
  if (loadType === 'bodyweight' && targetWeightKg === null) {
    return 0;
  }
  return targetWeightKg as number;
}

export class FirestoreWorkoutPlanRepository implements WorkoutPlanRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly ops: FirestoreOps;

  constructor(deps: FirestoreAdapterDeps = {}) {
    const resolved = resolveDeps(deps);
    this.db = resolved.db;
    this.auth = resolved.auth;
    this.ops = resolved.ops;
  }

  async getActive(): Promise<DocumentRecord<WorkoutPlan>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_PLANS_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('isActive', '==', true)
      );
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as WorkoutPlan), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch active workout plans');
    }
  }

  async getAll(): Promise<DocumentRecord<WorkoutPlan>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_PLANS_COLLECTION);
      const q = this.ops.query(colRef, this.ops.where('userId', '==', uid));
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as WorkoutPlan), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to list workout plans');
    }
  }

  async get(id: string): Promise<DocumentRecord<WorkoutPlan> | null> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(id, 'planId');
    try {
      const docRef = this.ops.doc(this.db, WORKOUT_PLANS_COLLECTION, planId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        return null;
      }
      const data = snap.data() as WorkoutPlan;
      assertDocumentOwnership(data.userId, uid, 'Workout plan');
      return { ...data, id: snap.id };
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch workout plan');
    }
  }

  async create(plan: NewGymRecord<WorkoutPlan>): Promise<string> {
    const uid = requireAuthenticatedUid(this.auth);
    const name = assertNonEmptyString(plan.name, 'name');
    const category = assertNonEmptyString(plan.category, 'category');
    validatePlanExercises(plan.exercises);

    try {
      const colRef = this.ops.collection(this.db, WORKOUT_PLANS_COLLECTION);
      const docRef = this.ops.doc(colRef);
      const now = currentFirestoreTimestamp();
      const payload: WorkoutPlan = {
        userId: uid,
        name,
        category,
        exercises: plan.exercises.map((ex) => ({ ...ex })),
        isActive: plan.isActive ?? true,
        createdAt: now,
        updatedAt: now,
        deactivatedAt: plan.isActive === false ? (plan.deactivatedAt ?? now) : null,
      };
      await this.ops.setDoc(docRef, payload);
      return docRef.id;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to create workout plan');
    }
  }

  async update(id: string, changes: PlanChanges): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(id, 'planId');
    const name = assertNonEmptyString(changes.name, 'name');
    const category = assertNonEmptyString(changes.category, 'category');
    validatePlanExercises(changes.exercises);

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_PLANS_COLLECTION, planId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout plan "${planId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutPlan).userId, uid, 'Workout plan');
      await this.ops.updateDoc(docRef, {
        name,
        category,
        exercises: changes.exercises.map((ex) => ({ ...ex })),
        updatedAt: currentFirestoreTimestamp(),
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update workout plan');
    }
  }

  async rename(id: string, newName: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(id, 'planId');
    const name = assertNonEmptyString(newName, 'name');
    try {
      const ref = this.ops.doc(this.db, WORKOUT_PLANS_COLLECTION, planId);
      const snapshot = await this.ops.getDoc(ref);
      if (!snapshot.exists()) throw new GymFirestoreError('not-found', 'Workout plan not found.');
      assertDocumentOwnership((snapshot.data() as WorkoutPlan).userId, uid, 'Workout plan');
      await this.ops.updateDoc(ref, { name, updatedAt: currentFirestoreTimestamp() });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to rename workout plan');
    }
  }

  async deactivate(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(id, 'planId');

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_PLANS_COLLECTION, planId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout plan "${planId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutPlan).userId, uid, 'Workout plan');
      const now = currentFirestoreTimestamp();
      await this.ops.updateDoc(docRef, {
        isActive: false,
        deactivatedAt: now,
        updatedAt: now,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to deactivate workout plan');
    }
  }

  async delete(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(id, 'planId');

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_PLANS_COLLECTION, planId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout plan "${planId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutPlan).userId, uid, 'Workout plan');
      await this.ops.deleteDoc(docRef);
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to delete workout plan');
    }
  }
}

export class FirestoreWorkoutScheduleRepository implements WorkoutScheduleRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly ops: FirestoreOps;

  constructor(deps: FirestoreAdapterDeps = {}) {
    const resolved = resolveDeps(deps);
    this.db = resolved.db;
    this.auth = resolved.auth;
    this.ops = resolved.ops;
  }

  async get(id: string): Promise<DocumentRecord<WorkoutSchedule> | null> {
    const uid = requireAuthenticatedUid(this.auth);
    const scheduleId = assertNonEmptyString(id, 'scheduleId');
    try {
      const docRef = this.ops.doc(this.db, WORKOUT_SCHEDULES_COLLECTION, scheduleId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        return null;
      }
      const data = snap.data() as WorkoutSchedule;
      assertDocumentOwnership(data.userId, uid, 'Workout schedule');
      return { ...data, id: snap.id };
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch workout schedule');
    }
  }

  async getAll(): Promise<DocumentRecord<WorkoutSchedule>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SCHEDULES_COLLECTION);
      const q = this.ops.query(colRef, this.ops.where('userId', '==', uid));
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as WorkoutSchedule), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to list workout schedules');
    }
  }

  async forWeekday(day: Weekday): Promise<DocumentRecord<WorkoutSchedule>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SCHEDULES_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('weekday', '==', day),
        this.ops.where('isActive', '==', true)
      );
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as WorkoutSchedule), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch schedules for weekday');
    }
  }

  async forPlan(planId: string): Promise<DocumentRecord<WorkoutSchedule>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    const validPlanId = assertNonEmptyString(planId, 'planId');
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SCHEDULES_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('planId', '==', validPlanId)
      );
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as WorkoutSchedule), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch schedules for plan');
    }
  }

  async create(schedule: NewGymRecord<WorkoutSchedule>): Promise<string> {
    const uid = requireAuthenticatedUid(this.auth);
    const planId = assertNonEmptyString(schedule.planId, 'planId');
    const weekday = assertWeekday(schedule.weekday);
    assertNonEmptyString(schedule.timezone, 'timezone');
    validateScheduleDates(schedule.startDate, schedule.endDate);

    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SCHEDULES_COLLECTION);
      const docRef = this.ops.doc(colRef);
      const now = currentFirestoreTimestamp();
      const payload: WorkoutSchedule = {
        userId: uid,
        planId,
        weekday,
        timezone: schedule.timezone,
        startDate: schedule.startDate,
        endDate: schedule.endDate ?? null,
        isActive: schedule.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      await this.ops.setDoc(docRef, payload);
      return docRef.id;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to create workout schedule');
    }
  }

  async update(id: string, changes: ScheduleChanges): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const scheduleId = assertNonEmptyString(id, 'scheduleId');
    const weekday = assertWeekday(changes.weekday);
    assertNonEmptyString(changes.timezone, 'timezone');
    validateScheduleDates(changes.startDate, changes.endDate);

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_SCHEDULES_COLLECTION, scheduleId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout schedule "${scheduleId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutSchedule).userId, uid, 'Workout schedule');
      await this.ops.updateDoc(docRef, {
        weekday,
        timezone: changes.timezone,
        startDate: changes.startDate,
        endDate: changes.endDate ?? null,
        updatedAt: currentFirestoreTimestamp(),
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update workout schedule');
    }
  }

  async deactivate(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const scheduleId = assertNonEmptyString(id, 'scheduleId');

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_SCHEDULES_COLLECTION, scheduleId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout schedule "${scheduleId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutSchedule).userId, uid, 'Workout schedule');
      await this.ops.updateDoc(docRef, {
        isActive: false,
        updatedAt: currentFirestoreTimestamp(),
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to deactivate workout schedule');
    }
  }

  async delete(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const scheduleId = assertNonEmptyString(id, 'scheduleId');

    try {
      const docRef = this.ops.doc(this.db, WORKOUT_SCHEDULES_COLLECTION, scheduleId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout schedule "${scheduleId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as WorkoutSchedule).userId, uid, 'Workout schedule');
      await this.ops.deleteDoc(docRef);
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to delete workout schedule');
    }
  }
}

export class FirestoreSessionExerciseRepository implements SessionExerciseRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly ops: FirestoreOps;

  constructor(deps: FirestoreAdapterDeps = {}) {
    const resolved = resolveDeps(deps);
    this.db = resolved.db;
    this.auth = resolved.auth;
    this.ops = resolved.ops;
  }

  private async assertParentSession(sessionId: string, uid: string): Promise<SessionDocument> {
    const validSessionId = assertNonEmptyString(sessionId, 'sessionId');
    const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, validSessionId);
    const sessionSnap = await this.ops.getDoc(sessionRef);
    if (!sessionSnap.exists()) {
      throw new GymFirestoreError('not-found', `Parent workout session "${validSessionId}" not found.`);
    }
    const sessionData = sessionSnap.data() as SessionDocument;
    assertDocumentOwnership(sessionData.userId, uid, 'Workout session');
    return sessionData;
  }

  async addExercise(
    sessionId: string,
    exercise: NewSessionExercise,
    entryId?: string
  ): Promise<string> {
    const uid = requireAuthenticatedUid(this.auth);
    validateExerciseDocumentFields(exercise);

    try {
      await this.assertParentSession(sessionId, uid);
      const exercisesCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION
      );
      const exerciseRef = entryId
        ? this.ops.doc(exercisesCol, assertNonEmptyString(entryId, 'entryId'))
        : this.ops.doc(exercisesCol);

      const payload: ExerciseDocument = {
        userId: uid,
        exerciseId: exercise.exerciseId.trim(),
        nameSnapshot: exercise.nameSnapshot.trim(),
        loadType: exercise.loadType,
        targetSets: exercise.targetSets,
        targetReps: exercise.targetReps,
        targetWeightKg: exercise.targetWeightKg,
      };
      await this.ops.setDoc(exerciseRef, payload);
      return exerciseRef.id;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to add exercise to session');
    }
  }

  async getExercises(sessionId: string): Promise<DocumentRecord<ExerciseDocument>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      await this.assertParentSession(sessionId, uid);
      const exercisesCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION
      );
      const q = this.ops.query(exercisesCol, this.ops.where('userId', '==', uid));
      const snap = await this.ops.getDocs(q);
      return snap.docs.map((d) => ({ ...(d.data() as ExerciseDocument), id: d.id }));
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch session exercises');
    }
  }

  async updateExercise(
    sessionId: string,
    exerciseEntryId: string,
    changes: SessionExerciseChanges
  ): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validEntryId = assertNonEmptyString(exerciseEntryId, 'exerciseEntryId');

    try {
      await this.assertParentSession(sessionId, uid);
      const exerciseRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        validEntryId
      );
      const snap = await this.ops.getDoc(exerciseRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Session exercise "${validEntryId}" not found.`);
      }
      const existing = snap.data() as ExerciseDocument;
      assertDocumentOwnership(existing.userId, uid, 'Session exercise');

      const merged: ExerciseDocument = {
        userId: uid,
        exerciseId: changes.exerciseId !== undefined ? changes.exerciseId : existing.exerciseId,
        nameSnapshot: changes.nameSnapshot !== undefined ? changes.nameSnapshot : existing.nameSnapshot,
        loadType: changes.loadType !== undefined ? changes.loadType : existing.loadType,
        targetSets: changes.targetSets !== undefined ? changes.targetSets : existing.targetSets,
        targetReps: changes.targetReps !== undefined ? changes.targetReps : existing.targetReps,
        targetWeightKg:
          changes.targetWeightKg !== undefined ? changes.targetWeightKg : existing.targetWeightKg,
      };
      validateExerciseDocumentFields(merged);

      await this.ops.updateDoc(exerciseRef, {
        exerciseId: merged.exerciseId.trim(),
        nameSnapshot: merged.nameSnapshot.trim(),
        loadType: merged.loadType,
        targetSets: merged.targetSets,
        targetReps: merged.targetReps,
        targetWeightKg: merged.targetWeightKg,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update session exercise');
    }
  }

  async removeExercise(sessionId: string, exerciseEntryId: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validEntryId = assertNonEmptyString(exerciseEntryId, 'exerciseEntryId');

    try {
      await this.assertParentSession(sessionId, uid);
      const exerciseRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        validEntryId
      );
      const snap = await this.ops.getDoc(exerciseRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Session exercise "${validEntryId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as ExerciseDocument).userId, uid, 'Session exercise');

      const setsCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        validEntryId,
        EXERCISE_SETS_SUBCOLLECTION
      );
      const setsSnap = await this.ops.getDocs(this.ops.query(setsCol, this.ops.where('userId', '==', uid)));
      const batch = this.ops.writeBatch(this.db);
      for (const setDoc of setsSnap.docs) {
        batch.delete(setDoc.ref);
      }
      batch.delete(exerciseRef);
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to remove session exercise');
    }
  }
}

export class FirestoreExerciseSetRepository implements ExerciseSetRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly ops: FirestoreOps;

  constructor(deps: FirestoreAdapterDeps = {}) {
    const resolved = resolveDeps(deps);
    this.db = resolved.db;
    this.auth = resolved.auth;
    this.ops = resolved.ops;
  }

  private async assertParentSessionAndExercise(
    sessionId: string,
    exerciseEntryId: string,
    uid: string
  ): Promise<void> {
    const validSessionId = assertNonEmptyString(sessionId, 'sessionId');
    const validEntryId = assertNonEmptyString(exerciseEntryId, 'exerciseEntryId');

    const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, validSessionId);
    const sessionSnap = await this.ops.getDoc(sessionRef);
    if (!sessionSnap.exists()) {
      throw new GymFirestoreError('not-found', `Parent workout session "${validSessionId}" not found.`);
    }
    assertDocumentOwnership((sessionSnap.data() as SessionDocument).userId, uid, 'Workout session');

    const exerciseRef = this.ops.doc(
      this.db,
      WORKOUT_SESSIONS_COLLECTION,
      validSessionId,
      SESSION_EXERCISES_SUBCOLLECTION,
      validEntryId
    );
    const exerciseSnap = await this.ops.getDoc(exerciseRef);
    if (!exerciseSnap.exists()) {
      throw new GymFirestoreError('not-found', `Parent session exercise "${validEntryId}" not found.`);
    }
    assertDocumentOwnership((exerciseSnap.data() as ExerciseDocument).userId, uid, 'Session exercise');
  }

  async createSet(
    sessionId: string,
    exerciseEntryId: string,
    set: NewExerciseSet
  ): Promise<string> {
    const uid = requireAuthenticatedUid(this.auth);
    const normalizedSet: SetDocument = {
      userId: uid,
      setNumber: set.setNumber,
      reps: set.reps,
      weightKg: set.weightKg,
      completed: set.completed,
      completedAt: set.completedAt,
    };
    validateSetDocumentFields(normalizedSet);

    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setsCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION
      );
      const setRef = this.ops.doc(setsCol);
      await this.ops.setDoc(setRef, normalizedSet);
      return setRef.id;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to create exercise set');
    }
  }

  async getSets(sessionId: string, exerciseEntryId: string): Promise<DocumentRecord<SetDocument>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setsCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION
      );
      const q = this.ops.query(setsCol, this.ops.where('userId', '==', uid));
      const snap = await this.ops.getDocs(q);
      return snap.docs
        .map((d) => ({ ...(d.data() as SetDocument), id: d.id }))
        .sort((a, b) => a.setNumber - b.setNumber);
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch exercise sets');
    }
  }

  async updateReps(
    sessionId: string,
    exerciseEntryId: string,
    setId: string,
    reps: number
  ): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validSetId = assertNonEmptyString(setId, 'setId');

    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION,
        validSetId
      );
      const snap = await this.ops.getDoc(setRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Exercise set "${validSetId}" not found.`);
      }
      const existing = snap.data() as SetDocument;
      assertDocumentOwnership(existing.userId, uid, 'Exercise set');
      validateSetDocumentFields({ ...existing, reps });
      await this.ops.updateDoc(setRef, { reps });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update set reps');
    }
  }

  async updateWeight(
    sessionId: string,
    exerciseEntryId: string,
    setId: string,
    weightKg: number
  ): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validSetId = assertNonEmptyString(setId, 'setId');

    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION,
        validSetId
      );
      const snap = await this.ops.getDoc(setRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Exercise set "${validSetId}" not found.`);
      }
      const existing = snap.data() as SetDocument;
      assertDocumentOwnership(existing.userId, uid, 'Exercise set');
      validateSetDocumentFields({ ...existing, weightKg });
      await this.ops.updateDoc(setRef, { weightKg });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update set weight');
    }
  }

  async updateCompletion(
    sessionId: string,
    exerciseEntryId: string,
    setId: string,
    completed: boolean
  ): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validSetId = assertNonEmptyString(setId, 'setId');
    if (typeof completed !== 'boolean') {
      throw new GymFirestoreError('invalid-input', 'completed must be a boolean.');
    }

    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION,
        validSetId
      );
      const snap = await this.ops.getDoc(setRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Exercise set "${validSetId}" not found.`);
      }
      const existing = snap.data() as SetDocument;
      assertDocumentOwnership(existing.userId, uid, 'Exercise set');

      const completedAt = completed ? currentFirestoreTimestamp() : null;
      validateSetDocumentFields({ ...existing, completed, completedAt });
      await this.ops.updateDoc(setRef, { completed, completedAt });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update set completion');
    }
  }

  async deleteSet(sessionId: string, exerciseEntryId: string, setId: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const validSetId = assertNonEmptyString(setId, 'setId');

    try {
      await this.assertParentSessionAndExercise(sessionId, exerciseEntryId, uid);
      const setRef = this.ops.doc(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION,
        exerciseEntryId,
        EXERCISE_SETS_SUBCOLLECTION,
        validSetId
      );
      const snap = await this.ops.getDoc(setRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Exercise set "${validSetId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as SetDocument).userId, uid, 'Exercise set');
      await this.ops.deleteDoc(setRef);
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to delete exercise set');
    }
  }
}

export class FirestoreWorkoutSessionRepository implements WorkoutSessionRepository {
  private readonly db: Firestore;
  private readonly auth: Auth;
  private readonly ops: FirestoreOps;

  constructor(deps: FirestoreAdapterDeps = {}) {
    const resolved = resolveDeps(deps);
    this.db = resolved.db;
    this.auth = resolved.auth;
    this.ops = resolved.ops;
  }

  private async hydrateSession(
    sessionId: string,
    sessionData: SessionDocument,
    uid: string
  ): Promise<DocumentRecord<WorkoutSession>> {
    const exercisesCol = this.ops.collection(
      this.db,
      WORKOUT_SESSIONS_COLLECTION,
      sessionId,
      SESSION_EXERCISES_SUBCOLLECTION
    );
    const exercisesSnap = await this.ops.getDocs(
      this.ops.query(exercisesCol, this.ops.where('userId', '==', uid))
    );

    const exercises: SessionExercise[] = await Promise.all(
      exercisesSnap.docs.map(async (exDoc) => {
        const exData = exDoc.data() as ExerciseDocument;
        const setsCol = this.ops.collection(
          this.db,
          WORKOUT_SESSIONS_COLLECTION,
          sessionId,
          SESSION_EXERCISES_SUBCOLLECTION,
          exDoc.id,
          EXERCISE_SETS_SUBCOLLECTION
        );
        const setsSnap = await this.ops.getDocs(
          this.ops.query(setsCol, this.ops.where('userId', '==', uid))
        );
        const completedSets: CompletedSet[] = setsSnap.docs
          .map((sDoc) => {
            const sData = sDoc.data() as SetDocument;
            return {
              setNumber: sData.setNumber,
              reps: sData.reps,
              weightKg: sData.weightKg,
              completed: sData.completed,
              completedAt: sData.completedAt,
            };
          })
          .sort((a, b) => a.setNumber - b.setNumber);

        return {
          entryId: exDoc.id,
          exerciseId: exData.exerciseId,
          nameSnapshot: exData.nameSnapshot,
          loadType: exData.loadType,
          targetSets: exData.targetSets,
          targetReps: exData.targetReps,
          targetWeightKg: exData.targetWeightKg,
          completedSets,
        };
      })
    );

    return {
      id: sessionId,
      userId: sessionData.userId,
      planId: sessionData.planId,
      scheduleId: sessionData.scheduleId ?? null,
      planNameSnapshot: sessionData.planNameSnapshot ?? '',
      categorySnapshot: sessionData.categorySnapshot ?? '',
      workoutDate: sessionData.workoutDate,
      timezone: sessionData.timezone ?? 'UTC',
      status: sessionData.status,
      startedAt: sessionData.startedAt,
      completedAt: sessionData.completedAt,
      exercises,
      createdAt: sessionData.startedAt,
      updatedAt: sessionData.completedAt ?? sessionData.startedAt,
    };
  }

  async get(id: string): Promise<DocumentRecord<WorkoutSession> | null> {
    const uid = requireAuthenticatedUid(this.auth);
    const sessionId = assertNonEmptyString(id, 'sessionId');
    try {
      const docRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, sessionId);
      const snap = await this.ops.getDoc(docRef);
      if (!snap.exists()) {
        return null;
      }
      const data = snap.data() as SessionDocument;
      assertDocumentOwnership(data.userId, uid, 'Workout session');
      return await this.hydrateSession(snap.id, data, uid);
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch workout session');
    }
  }

  async history(
    from: string,
    through: string,
    pageLimit: number,
    cursor?: string
  ): Promise<{ records: DocumentRecord<WorkoutSession>[]; nextCursor: string | null }> {
    const uid = requireAuthenticatedUid(this.auth);
    if (!isCalendarDate(from) || !isCalendarDate(through) || from > through) {
      throw new GymFirestoreError('invalid-input', 'Invalid history date range.');
    }
    if (!Number.isInteger(pageLimit) || pageLimit < 1 || pageLimit > 100) {
      throw new GymFirestoreError('invalid-input', 'Invalid history page limit.');
    }

    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SESSIONS_COLLECTION);
      const constraints: QueryConstraint[] = [
        this.ops.where('userId', '==', uid),
        this.ops.where('workoutDate', '>=', from),
        this.ops.where('workoutDate', '<=', through),
        this.ops.orderBy('workoutDate', 'desc'),
      ];

      if (cursor) {
        const cursorSnap = await this.ops.getDoc(
          this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, cursor)
        );
        if (cursorSnap.exists()) {
          assertDocumentOwnership((cursorSnap.data() as SessionDocument).userId, uid, 'Cursor session');
          constraints.push(this.ops.startAfter(cursorSnap));
        }
      }

      constraints.push(this.ops.limit(pageLimit + 1));
      const snap = await this.ops.getDocs(this.ops.query(colRef, ...constraints));
      const hasMore = snap.docs.length > pageLimit;
      const pageDocs = hasMore ? snap.docs.slice(0, pageLimit) : snap.docs;
      const records = await Promise.all(
        pageDocs.map((d) => this.hydrateSession(d.id, d.data() as SessionDocument, uid))
      );
      const nextCursor = hasMore && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;
      return { records, nextCursor };
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch workout history');
    }
  }

  async forPlan(planId: string): Promise<DocumentRecord<WorkoutSession>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    const validPlanId = assertNonEmptyString(planId, 'planId');
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SESSIONS_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('planId', '==', validPlanId)
      );
      const snap = await this.ops.getDocs(q);
      return await Promise.all(
        snap.docs.map((d) => this.hydrateSession(d.id, d.data() as SessionDocument, uid))
      );
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch sessions for plan');
    }
  }

  async completed(from: string, through: string): Promise<DocumentRecord<WorkoutSession>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    if (!isCalendarDate(from) || !isCalendarDate(through) || from > through) {
      throw new GymFirestoreError('invalid-input', 'Invalid completed sessions date range.');
    }
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SESSIONS_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('status', '==', 'completed'),
        this.ops.where('workoutDate', '>=', from),
        this.ops.where('workoutDate', '<=', through)
      );
      const snap = await this.ops.getDocs(q);
      return await Promise.all(
        snap.docs.map((d) => this.hydrateSession(d.id, d.data() as SessionDocument, uid))
      );
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch completed sessions');
    }
  }

  async forScheduleDate(
    _scheduleId: string,
    date: string
  ): Promise<DocumentRecord<WorkoutSession>[]> {
    const uid = requireAuthenticatedUid(this.auth);
    if (!isCalendarDate(date)) {
      throw new GymFirestoreError('invalid-input', 'Invalid workout date.');
    }
    try {
      const colRef = this.ops.collection(this.db, WORKOUT_SESSIONS_COLLECTION);
      const q = this.ops.query(
        colRef,
        this.ops.where('userId', '==', uid),
        this.ops.where('workoutDate', '==', date)
      );
      const snap = await this.ops.getDocs(q);
      return await Promise.all(
        snap.docs.map((d) => this.hydrateSession(d.id, d.data() as SessionDocument, uid))
      );
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch sessions for date');
    }
  }

  async create(session: NewGymRecord<WorkoutSession>): Promise<string> {
    const uid = requireAuthenticatedUid(this.auth);
    if (!isCalendarDate(session.workoutDate)) {
      throw new GymFirestoreError('invalid-input', 'workoutDate must be a valid YYYY-MM-DD date.');
    }
    const status = assertSessionStatus(session.status);

    // Validate all exercises and sets before writing anything.
    const validatedExercises: { entryId?: string; doc: ExerciseDocument; sets: SetDocument[] }[] = [];
    for (const ex of session.exercises) {
      const exDoc: ExerciseDocument = {
        userId: uid,
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        loadType: ex.loadType,
        targetSets: ex.targetSets,
        targetReps: ex.targetReps,
        targetWeightKg: normalizeExerciseTargetWeight(ex.loadType, ex.targetWeightKg),
      };
      validateExerciseDocumentFields(exDoc);

      const sets: SetDocument[] = (ex.completedSets ?? []).map((s) => {
        const setDoc: SetDocument = {
          userId: uid,
          setNumber: s.setNumber,
          reps: s.reps,
          weightKg: s.weightKg === null && ex.loadType === 'bodyweight' ? 0 : (s.weightKg as number),
          completed: s.completed,
          completedAt: s.completedAt,
        };
        validateSetDocumentFields(setDoc);
        return setDoc;
      });

      validatedExercises.push({
        entryId: ex.entryId?.trim() || undefined,
        doc: exDoc,
        sets,
      });
    }

    try {
      const sessionsCol = this.ops.collection(this.db, WORKOUT_SESSIONS_COLLECTION);
      const sessionRef = this.ops.doc(sessionsCol);
      const batch = this.ops.writeBatch(this.db);

      const sessionDoc: SessionDocument = {
        userId: uid,
        planId: session.planId ?? null,
        scheduleId: session.scheduleId ?? null,
        planNameSnapshot: session.planNameSnapshot,
        categorySnapshot: session.categorySnapshot,
        timezone: session.timezone,
        workoutDate: session.workoutDate,
        status,
        startedAt: session.startedAt ?? currentFirestoreTimestamp(),
        completedAt: status === 'completed' ? (session.completedAt ?? currentFirestoreTimestamp()) : null,
      };
      batch.set(sessionRef, sessionDoc);

      const exercisesCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionRef.id,
        SESSION_EXERCISES_SUBCOLLECTION
      );

      for (const item of validatedExercises) {
        const exRef = item.entryId ? this.ops.doc(exercisesCol, item.entryId) : this.ops.doc(exercisesCol);
        batch.set(exRef, item.doc);

        const setsCol = this.ops.collection(
          this.db,
          WORKOUT_SESSIONS_COLLECTION,
          sessionRef.id,
          SESSION_EXERCISES_SUBCOLLECTION,
          exRef.id,
          EXERCISE_SETS_SUBCOLLECTION
        );
        for (const setDoc of item.sets) {
          const setRef = this.ops.doc(setsCol);
          batch.set(setRef, setDoc);
        }
      }

      await batch.commit();
      return sessionRef.id;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to create workout session');
    }
  }

  async updateInProgress(
    id: string,
    changes: Pick<WorkoutSession, 'exercises' | 'status' | 'completedAt'>
  ): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const sessionId = assertNonEmptyString(id, 'sessionId');
    const nextStatus = assertSessionStatus(changes.status);

    const validatedExercises: { entryId: string; doc: ExerciseDocument; sets: SetDocument[] }[] = [];
    for (const ex of changes.exercises) {
      const entryId = assertNonEmptyString(ex.entryId, 'entryId');
      const exDoc: ExerciseDocument = {
        userId: uid,
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        loadType: ex.loadType,
        targetSets: ex.targetSets,
        targetReps: ex.targetReps,
        targetWeightKg: normalizeExerciseTargetWeight(ex.loadType, ex.targetWeightKg),
      };
      validateExerciseDocumentFields(exDoc);

      const sets: SetDocument[] = (ex.completedSets ?? []).map((s) => {
        const setDoc: SetDocument = {
          userId: uid,
          setNumber: s.setNumber,
          reps: s.reps,
          weightKg: s.weightKg === null && ex.loadType === 'bodyweight' ? 0 : (s.weightKg as number),
          completed: s.completed,
          completedAt: s.completedAt,
        };
        validateSetDocumentFields(setDoc);
        return setDoc;
      });
      validatedExercises.push({ entryId, doc: exDoc, sets });
    }

    try {
      const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, sessionId);
      const snap = await this.ops.getDoc(sessionRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout session "${sessionId}" not found.`);
      }
      const existing = snap.data() as SessionDocument;
      assertDocumentOwnership(existing.userId, uid, 'Workout session');
      if (existing.status !== 'in_progress') {
        throw new GymFirestoreError('invalid-input', 'Only an in-progress session can be updated.');
      }

      const exercisesCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION
      );
      const existingExSnap = await this.ops.getDocs(
        this.ops.query(exercisesCol, this.ops.where('userId', '==', uid))
      );

      const batch = this.ops.writeBatch(this.db);
      batch.update(sessionRef, {
        status: nextStatus,
        completedAt: nextStatus === 'completed' ? (changes.completedAt ?? currentFirestoreTimestamp()) : null,
      });

      // Clear existing nested exercises and sets, then write the validated current state.
      for (const oldEx of existingExSnap.docs) {
        const oldSetsCol = this.ops.collection(
          this.db,
          WORKOUT_SESSIONS_COLLECTION,
          sessionId,
          SESSION_EXERCISES_SUBCOLLECTION,
          oldEx.id,
          EXERCISE_SETS_SUBCOLLECTION
        );
        const oldSetsSnap = await this.ops.getDocs(
          this.ops.query(oldSetsCol, this.ops.where('userId', '==', uid))
        );
        for (const oldSet of oldSetsSnap.docs) {
          batch.delete(oldSet.ref);
        }
        batch.delete(oldEx.ref);
      }

      for (const item of validatedExercises) {
        const exRef = this.ops.doc(exercisesCol, item.entryId);
        batch.set(exRef, item.doc);
        const setsCol = this.ops.collection(
          this.db,
          WORKOUT_SESSIONS_COLLECTION,
          sessionId,
          SESSION_EXERCISES_SUBCOLLECTION,
          exRef.id,
          EXERCISE_SETS_SUBCOLLECTION
        );
        for (const setDoc of item.sets) {
          batch.set(this.ops.doc(setsCol), setDoc);
        }
      }

      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update in-progress workout session');
    }
  }

  async updateStatus(id: string, status: SessionStatus): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const sessionId = assertNonEmptyString(id, 'sessionId');
    const validStatus = assertSessionStatus(status);

    try {
      const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, sessionId);
      const snap = await this.ops.getDoc(sessionRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout session "${sessionId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as SessionDocument).userId, uid, 'Workout session');
      await this.ops.updateDoc(sessionRef, {
        status: validStatus,
        completedAt: validStatus === 'completed' ? currentFirestoreTimestamp() : null,
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to update session status');
    }
  }

  async complete(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const sessionId = assertNonEmptyString(id, 'sessionId');

    try {
      const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, sessionId);
      const snap = await this.ops.getDoc(sessionRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout session "${sessionId}" not found.`);
      }
      const data = snap.data() as SessionDocument;
      assertDocumentOwnership(data.userId, uid, 'Workout session');
      if (data.status !== 'in_progress') {
        throw new GymFirestoreError('invalid-input', 'Only an in-progress session can be completed.');
      }
      await this.ops.updateDoc(sessionRef, {
        status: 'completed',
        completedAt: currentFirestoreTimestamp(),
      });
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to complete workout session');
    }
  }

  async delete(id: string): Promise<void> {
    const uid = requireAuthenticatedUid(this.auth);
    const sessionId = assertNonEmptyString(id, 'sessionId');

    try {
      const sessionRef = this.ops.doc(this.db, WORKOUT_SESSIONS_COLLECTION, sessionId);
      const snap = await this.ops.getDoc(sessionRef);
      if (!snap.exists()) {
        throw new GymFirestoreError('not-found', `Workout session "${sessionId}" not found.`);
      }
      assertDocumentOwnership((snap.data() as SessionDocument).userId, uid, 'Workout session');

      const exercisesCol = this.ops.collection(
        this.db,
        WORKOUT_SESSIONS_COLLECTION,
        sessionId,
        SESSION_EXERCISES_SUBCOLLECTION
      );
      const exSnap = await this.ops.getDocs(
        this.ops.query(exercisesCol, this.ops.where('userId', '==', uid))
      );

      const batch = this.ops.writeBatch(this.db);
      for (const exDoc of exSnap.docs) {
        const setsCol = this.ops.collection(
          this.db,
          WORKOUT_SESSIONS_COLLECTION,
          sessionId,
          SESSION_EXERCISES_SUBCOLLECTION,
          exDoc.id,
          EXERCISE_SETS_SUBCOLLECTION
        );
        const setsSnap = await this.ops.getDocs(
          this.ops.query(setsCol, this.ops.where('userId', '==', uid))
        );
        for (const setDoc of setsSnap.docs) {
          batch.delete(setDoc.ref);
        }
        batch.delete(exDoc.ref);
      }
      batch.delete(sessionRef);
      await batch.commit();
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to delete workout session');
    }
  }
}

export function createFirestoreGymRepositories(
  deps: FirestoreAdapterDeps = {}
): Required<GymRepositories> {
  return {
    plans: new FirestoreWorkoutPlanRepository(deps),
    schedules: new FirestoreWorkoutScheduleRepository(deps),
    sessions: new FirestoreWorkoutSessionRepository(deps),
    exercises: new FirestoreSessionExerciseRepository(deps),
    sets: new FirestoreExerciseSetRepository(deps),
  };
}
