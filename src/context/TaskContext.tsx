import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { UserRecord } from '../services/authService';
import {
  getAllActiveTasks,
  setTaskCompletion,
  deactivateTask,
} from '../services/taskService';
import { Task, TaskWithCompletion, Weekday } from '../types/task';
import { formatLocalDate } from '../utils/dateUtils';

export interface TaskLoadErrorState {
  type: 'permission' | 'network' | 'auth' | 'general';
  message: string;
}

interface TaskContextValue {
  allTasks: Task[];
  completionsByDate: Record<string, Record<string, boolean>>;
  loading: boolean;
  error: TaskLoadErrorState | null;
  getTasksForDate: (weekday: Weekday, dateStr: string) => TaskWithCompletion[];
  toggleTaskCompletion: (
    taskId: string,
    dateStr: string,
    nextCompleted: boolean
  ) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  refreshTasks: () => Promise<void>;
}

const TaskContext = createContext<TaskContextValue | undefined>(undefined);

function mapFirestoreError(err: any): TaskLoadErrorState {
  const errMsg: string = err?.message || String(err);
  const errCode: string = err?.code || '';

  if (errCode === 'permission-denied' || errMsg.toLowerCase().includes('permission')) {
    return {
      type: 'permission',
      message: 'Missing or insufficient permissions. Please verify your authentication session.',
    };
  }
  if (
    errCode === 'unavailable' ||
    errMsg.toLowerCase().includes('network') ||
    errMsg.toLowerCase().includes('offline')
  ) {
    return {
      type: 'network',
      message: 'Network connectivity issue. Please check your internet connection.',
    };
  }
  if (
    errMsg.toLowerCase().includes('auth') ||
    errMsg.toLowerCase().includes('authenticated')
  ) {
    return {
      type: 'auth',
      message: 'Authentication session expired. Please sign in again.',
    };
  }
  return {
    type: 'general',
    message: 'Failed to load tasks. Please try again.',
  };
}

interface TaskProviderProps {
  user: UserRecord | null;
  children: React.ReactNode;
}

export const TaskProvider: React.FC<TaskProviderProps> = ({ user, children }) => {
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [completionsByDate, setCompletionsByDate] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<TaskLoadErrorState | null>(null);

  useEffect(() => {
    const userId = user?.userId;
    if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
      setAllTasks([]);
      setCompletionsByDate({});
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    let tasksInitialized = false;
    let completionsInitialized = false;
    const markReadyIfBothLoaded = () => {
      if (tasksInitialized && completionsInitialized) {
        setLoading(false);
      }
    };

    const tasksQuery = query(collection(db, 'tasks'), where('userId', '==', userId));
    const unsubTasks = onSnapshot(
      tasksQuery,
      (snapshot) => {
        const nextTasks: Task[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.isActive !== false) {
            let taskStartDate = data.startDate;
            if (!taskStartDate && data.createdAt) {
              try {
                const d = data.createdAt.toDate
                  ? data.createdAt.toDate()
                  : new Date(data.createdAt);
                taskStartDate = formatLocalDate(d);
              } catch {
                taskStartDate = '2000-01-01';
              }
            }
            if (!taskStartDate) {
              taskStartDate = '2000-01-01';
            }

            nextTasks.push({
              id: docSnap.id,
              userId: data.userId,
              title: data.title,
              daysOfWeek: data.daysOfWeek || [],
              category: data.category,
              dateCategory: data.dateCategory,
              isActive: data.isActive ?? true,
              startDate: taskStartDate,
              endDate: data.endDate,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            });
          }
        });
        setAllTasks(nextTasks);
        setError(null);
        tasksInitialized = true;
        markReadyIfBothLoaded();
      },
      (err) => {
        console.error('[TaskProvider] Tasks snapshot error:', err);
        setError(mapFirestoreError(err));
        tasksInitialized = true;
        markReadyIfBothLoaded();
      }
    );

    const completionsQuery = query(
      collection(db, 'taskCompletions'),
      where('userId', '==', userId)
    );
    const unsubCompletions = onSnapshot(
      completionsQuery,
      (snapshot) => {
        const nextMap: Record<string, Record<string, boolean>> = {};
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.date && data.taskId) {
            if (!nextMap[data.date]) {
              nextMap[data.date] = {};
            }
            nextMap[data.date][data.taskId] = !!data.completed;
          }
        });
        setCompletionsByDate(nextMap);
        completionsInitialized = true;
        markReadyIfBothLoaded();
      },
      (err) => {
        console.error('[TaskProvider] Completions snapshot error:', err);
        setError(mapFirestoreError(err));
        completionsInitialized = true;
        markReadyIfBothLoaded();
      }
    );

    return () => {
      unsubTasks();
      unsubCompletions();
    };
  }, [user?.userId]);

  const getTasksForDate = useCallback(
    (weekday: Weekday, dateStr: string): TaskWithCompletion[] => {
      const dateCompletions = completionsByDate[dateStr] || {};
      return allTasks
        .filter((task) => {
          if (!task.daysOfWeek.includes(weekday)) return false;
          if (dateStr && task.startDate && dateStr < task.startDate) return false;
          if (dateStr && task.endDate && dateStr > task.endDate) return false;
          return true;
        })
        .map((task) => ({
          ...task,
          completed: dateCompletions[task.id] === true,
        }));
    },
    [allTasks, completionsByDate]
  );

  const toggleTaskCompletion = useCallback(
    async (taskId: string, dateStr: string, nextCompleted: boolean) => {
      if (!user?.userId) return;

      const prevCompleted = completionsByDate[dateStr]?.[taskId] === true;
      // Optimistic background state update
      setCompletionsByDate((prev) => ({
        ...prev,
        [dateStr]: {
          ...(prev[dateStr] || {}),
          [taskId]: nextCompleted,
        },
      }));

      try {
        await setTaskCompletion(user.userId, taskId, dateStr, nextCompleted);
      } catch (err) {
        // Revert on error
        setCompletionsByDate((prev) => ({
          ...prev,
          [dateStr]: {
            ...(prev[dateStr] || {}),
            [taskId]: prevCompleted,
          },
        }));
        throw err;
      }
    },
    [user?.userId, completionsByDate]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!user?.userId) return;

      const previousTasks = allTasks;
      // Optimistic background removal
      setAllTasks((prev) => prev.filter((t) => t.id !== taskId));

      try {
        await deactivateTask(user.userId, taskId);
      } catch (err) {
        setAllTasks(previousTasks);
        throw err;
      }
    },
    [user?.userId, allTasks]
  );

  const refreshTasks = useCallback(async () => {
    if (!user?.userId) return;
    try {
      const active = await getAllActiveTasks(user.userId);
      setAllTasks(active);
      setError(null);
    } catch (err) {
      setError(mapFirestoreError(err));
    }
  }, [user?.userId]);

  return (
    <TaskContext.Provider
      value={{
        allTasks,
        completionsByDate,
        loading,
        error,
        getTasksForDate,
        toggleTaskCompletion,
        deleteTask,
        refreshTasks,
      }}
    >
      {children}
    </TaskContext.Provider>
  );
};

export function useTasks(): TaskContextValue {
  const ctx = useContext(TaskContext);
  if (!ctx) {
    throw new Error('useTasks must be used within a TaskProvider');
  }
  return ctx;
}

