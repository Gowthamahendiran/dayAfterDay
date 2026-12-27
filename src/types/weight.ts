import type { Timestamp } from 'firebase/firestore';

export interface WeightGoalFields {
  weightGoal?: number;
  weightGoalUnit?: 'kg';
}

export interface WeightRecord {
  userId: string;
  date: string;
  weight: number;
  unit: 'kg';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type WeightTrend = 'up' | 'down' | 'same' | 'initial';

export interface WeightHistoryItem extends WeightRecord {
  change: number | null;
  trend: WeightTrend;
}

export type WeightViewMode = 'list' | 'graph';
export type WeightHistoryFilter = 'week' | 'month' | 'all';
export type WeightSortOption = 'newest' | 'oldest' | 'weight-desc' | 'weight-asc';
