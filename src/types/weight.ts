import { Timestamp } from 'firebase/firestore';

export interface WeightRecord {
  _id: string;
  userId: string;
  date: string; // YYYY-MM-DD local calendar date
  weight: number; // Weight in kg
  createdAt?: Timestamp | Date | unknown;
  updatedAt?: Timestamp | Date | unknown;
}

export type WeightTrend = 'up' | 'down' | 'same' | 'initial';

export interface WeightHistoryItem extends WeightRecord {
  change: number | null; // Difference compared to previous recorded entry (kg)
  trend: WeightTrend;
}

export type WeightViewMode = 'list' | 'graph';

export type WeightHistoryFilter = 'week' | 'month' | 'year';

export type WeightSortOption = 'newest' | 'oldest' | 'weight-desc' | 'weight-asc';

