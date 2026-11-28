import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { UserRecord } from '../services/authService';
import {
  WEIGHT_COLLECTION,
  addWeightForToday,
  computeWeightHistory,
  getUserWeightHistory,
} from '../services/weightService';
import { WeightHistoryItem, WeightRecord } from '../types/weight';
import { formatLocalDate } from '../utils/dateUtils';

interface WeightContextValue {
  history: WeightHistoryItem[];
  loading: boolean;
  error: string | null;
  addWeight: (weightInput: number, dateStr?: string) => Promise<WeightRecord>;
  refreshWeights: () => Promise<void>;
}

const WeightContext = createContext<WeightContextValue | undefined>(undefined);

interface WeightProviderProps {
  user: UserRecord | null;
  children: React.ReactNode;
}

export const WeightProvider: React.FC<WeightProviderProps> = ({ user, children }) => {
  const [history, setHistory] = useState<WeightHistoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = user?.userId;
    if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
      setHistory([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const weightRef = collection(db, WEIGHT_COLLECTION);
    const q = query(weightRef, where('userId', '==', userId));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const records: WeightRecord[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (typeof data.weight === 'number' && typeof data.date === 'string') {
            records.push({
              _id: data._id || docSnap.id,
              userId: data.userId,
              date: data.date,
              weight: data.weight,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            });
          }
        });
        setHistory(computeWeightHistory(records));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error('[WeightProvider] Snapshot error:', err);
        setError(err?.message || 'Unable to load your weight history.');
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [user?.userId]);

  const addWeight = useCallback(
    async (weightInput: number, dateStr: string = formatLocalDate(new Date())) => {
      if (!user?.userId) {
        throw new Error('User is not authenticated.');
      }
      const created = await addWeightForToday(user.userId, weightInput, dateStr);
      // Update state immediately in background; onSnapshot will keep it synced
      setHistory((prev) => {
        const filtered = prev.filter((item) => item._id !== created._id);
        return computeWeightHistory([created, ...filtered]);
      });
      return created;
    },
    [user?.userId]
  );

  const refreshWeights = useCallback(async () => {
    if (!user?.userId) return;
    try {
      const items = await getUserWeightHistory(user.userId);
      setHistory(items);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load your weight history.');
    }
  }, [user?.userId]);

  return (
    <WeightContext.Provider
      value={{
        history,
        loading,
        error,
        addWeight,
        refreshWeights,
      }}
    >
      {children}
    </WeightContext.Provider>
  );
};

export function useWeights(): WeightContextValue {
  const ctx = useContext(WeightContext);
  if (!ctx) {
    throw new Error('useWeights must be used within a WeightProvider');
  }
  return ctx;
}

