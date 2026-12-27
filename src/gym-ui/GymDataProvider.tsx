import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { gymService, type GymService } from '../gym';
import { localWorkoutDate } from '../gym/domain';
import type { Weekday } from '../gym/models';
import { GymResourceCache, type GymTopic } from '../gym/gymResourceCache';
import { NOTE_FOLDERS_COLLECTION, NOTE_ITEMS_COLLECTION, sortNoteFolders, sortChecklistItems } from '../services/noteService';
import { getUserWeightHistory } from '../services/weightService';
import type { NoteFolder, NoteChecklistItem } from '../types/note';
import { useGymProfile } from './GymLogoutContext';
import { StartupLoading } from '../components/StartupLoading';

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const gymToday = () => localWorkoutDate(new Date(), zone);
export const completedKey = (date: string) => 'completed:all:' + date;
export const loadPlansSchedules = async () => {
  const [plans, schedules] = await Promise.all([gymService.activePlans(), gymService.allSchedules()]);
  return { plans, schedules };
};
export const loadNotes = async (uid: string) => {
  const [folders, items] = await Promise.all([
    getDocs(query(collection(db, NOTE_FOLDERS_COLLECTION), where('userId', '==', uid))),
    getDocs(query(collection(db, NOTE_ITEMS_COLLECTION), where('userId', '==', uid))),
  ]);
  return {
    folders: sortNoteFolders(folders.docs.map(d => ({ ...d.data(), id: d.id } as NoteFolder))),
    items: sortChecklistItems(items.docs.map(d => ({ ...d.data(), id: d.id } as NoteChecklistItem))),
  };
};
export function loadCompleted(cache: GymResourceCache, date: string) {
  return cache.fetch(completedKey(date), ['statistics'], () => gymService.completedForStatistics('0001-01-01', date));
}
export function loadQueue(cache: GymResourceCache, date: string) {
  const days: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const day = days[(new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7];
  return Promise.all([
    cache.fetch('plans:schedules', ['plans', 'schedules'], loadPlansSchedules),
    gymService.history(date, date, 100),
  ]).then(async ([list, history]) => {
    const records = await Promise.all(history.records.map(session => {
      const plan = list.plans.find(item => item.id === session.planId);
      return plan ? gymService.refreshSessionPlan(session, plan) : Promise.resolve(session);
    }));
    return { plans: list.plans, schedules: list.schedules.filter(s => s.weekday === day), history: records };
  });
}
export function loadHistory(cache: GymResourceCache, date: string) {
  return Promise.all([
    loadCompleted(cache, date),
    cache.fetch('plans:all', ['plans'], () => gymService.allPlans()),
  ]).then(([completed, plans]) => ({
    completed: completed.filter(session => session.status === 'completed'), plans,
  }));
}

const writes: Partial<Record<keyof GymService, GymTopic[]>> = {
  createPlan: ['plans'], updatePlan: ['plans', 'sessions'], renamePlan: ['plans'], deactivatePlan: ['plans'], deletePlan: ['plans'],
  createSchedule: ['schedules'], updateSchedule: ['schedules'], deactivateSchedule: ['schedules'], deleteSchedule: ['schedules'],
  startScheduledSession: ['sessions'], recordSets: ['sessions'], finishSession: ['sessions', 'statistics'], cancelSession: ['sessions'],
  updateSessionStatus: ['sessions', 'statistics'], completeSession: ['sessions', 'statistics'], deleteSession: ['sessions', 'statistics'],
  addSessionExercise: ['sessions'], updateSessionExercise: ['sessions'], removeSessionExercise: ['sessions'],
  createExerciseSet: ['sessions'], updateSetReps: ['sessions'], updateSetWeight: ['sessions'],
  updateSetCompletion: ['sessions'], deleteExerciseSet: ['sessions'],
};
function cachedService(cache: GymResourceCache): GymService {
  return new Proxy(gymService, {
    get(target, property, receiver) {
      const method = Reflect.get(target, property, receiver);
      const topics = writes[property as keyof GymService];
      if (typeof method !== 'function' || !topics) return typeof method === 'function' ? method.bind(target) : method;
      return (...args: unknown[]) => {
        const result = method.apply(target, args);
        return Promise.resolve(result).then(value => {
          if (property === 'updatePlan') cache.invalidateSessionDetails();
          const sessionId = topics.includes('sessions') && property !== 'startScheduledSession' && property !== 'updatePlan' ? args[0] : null;
          const scoped: GymTopic[] = typeof sessionId === 'string' ? [`session:${sessionId}`] : [];
          cache.invalidate([...topics, ...scoped]);
          return value;
        });
      };
    },
  });
}
const DataContext = createContext<{ cache: GymResourceCache; service: GymService } | null>(null);
export function GymDataProvider({ children, preferencesReady }: { children: React.ReactNode; preferencesReady: boolean }) {
  const profile = useGymProfile();
  return <DataSession key={profile?.userId || 'none'} uid={profile?.userId} preferencesReady={preferencesReady}>{children}</DataSession>;
}
function DataSession({ uid, children, preferencesReady }: { uid?: string; children: React.ReactNode; preferencesReady: boolean }) {
  const [cache] = useState(() => new GymResourceCache());
  const service = useMemo(() => cachedService(cache), [cache]);
  useEffect(() => {
    if (!uid) return;
    const date = gymToday();
    const warm = [
      cache.fetch('plans:schedules', ['plans', 'schedules'], loadPlansSchedules),
      cache.fetch('queue:' + date, ['plans', 'schedules', 'sessions'], () => loadQueue(cache, date)),
      loadCompleted(cache, date),
      cache.fetch('history:' + date, ['sessions', 'plans'], () => loadHistory(cache, date)),
      cache.fetch('notes', ['notes'], () => loadNotes(uid)),
      cache.fetch('weight', ['weight'], () => getUserWeightHistory(uid)),
    ];
    // Prefetch in the background. Each screen already handles its own
    // loading, error and retry state through the resource cache.
    void Promise.allSettled(warm);
  }, [cache, uid]);
  useEffect(() => {
    let backgroundAt: number | null = null;
    const listener = AppState.addEventListener('change', state => {
      if (state === 'background') backgroundAt = Date.now();
      if (state === 'active' && backgroundAt !== null) {
        if (Date.now() - backgroundAt >= 60000) cache.invalidateAll();
        backgroundAt = null;
      }
    });
    return () => listener.remove();
  }, [cache]);
  if (!preferencesReady) return <StartupLoading />;
  return <DataContext.Provider value={{ cache, service }}>{children}</DataContext.Provider>;
}
export function useGymData() {
  const value = useContext(DataContext);
  if (!value) throw new Error('GymDataProvider is required.');
  return value;
}
export function useGymResource<T>(key: string, topics: GymTopic[], load: () => Promise<T>) {
  const { cache } = useGymData();
  const topicKey = JSON.stringify(topics);
  const stableTopics = useMemo(() => JSON.parse(topicKey) as GymTopic[], [topicKey]);
  const subscribe = cache.subscribe;
  const getSnapshot = useCallback(() => cache.snapshot(key), [cache, key]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useFocusEffect(useCallback(() => {
    if (snapshot.stale) void cache.fetch(key, stableTopics, load).catch(() => {});
  }, [cache, key, stableTopics, load, snapshot.stale]));
  return {
    data: (snapshot.data ?? null) as T | null,
    error: snapshot.error,
    loading: snapshot.data === undefined && (snapshot.stale || snapshot.loading),
    refreshing: snapshot.stale || snapshot.loading,
    refresh: () => cache.invalidateKey(key),
  };
}
