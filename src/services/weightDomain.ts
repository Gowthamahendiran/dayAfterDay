import { formatLocalDate } from '../utils/localDate.ts';
import type { WeightHistoryFilter, WeightHistoryItem, WeightRecord, WeightTrend } from '../types/weight';

export function weightCollectionPath(): [string] {
  return ['weight_tracker'];
}

export function weightDocumentPath(uid: string, date: string): [string, string] {
  return ['weight_tracker', uid + '_' + date];
}

export function isWeightDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 500;
}

export function weightWrite<T>(date: string, weight: number, exists: boolean, timestamp: () => T) {
  if (!isWeightDate(date)) throw new Error('Enter a valid calendar date.');
  if (!isValidWeight(weight)) throw new Error('Weight must be greater than 0 and below 500 kg.');
  const data = { date, weight, unit: 'kg' as const, updatedAt: timestamp() };
  return exists ? data : { ...data, createdAt: timestamp() };
}

export function weightRange(days: 7 | 30, today = new Date()) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  start.setDate(start.getDate() - days + 1);
  return { start: formatLocalDate(start), end: formatLocalDate(today) };
}

export function filterWeightHistory(records: WeightRecord[], filter: WeightHistoryFilter, today = new Date()) {
  if (filter === 'all') return records;
  const { start, end } = weightRange(filter === 'week' ? 7 : 30, today);
  return records.filter(record => record.date >= start && record.date <= end);
}

export function computeWeightHistory(records: WeightRecord[]): WeightHistoryItem[] {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  return sorted.map((record, index) => {
    const previous = sorted[index + 1];
    if (!previous) return { ...record, change: null, trend: 'initial' as WeightTrend };
    const change = Number((record.weight - previous.weight).toFixed(2));
    const trend: WeightTrend = change > 0 ? 'up' : change < 0 ? 'down' : 'same';
    return { ...record, change, trend };
  });
}
