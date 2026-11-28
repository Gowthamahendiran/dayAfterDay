import {
  collection,
  doc,
  getDocs,
  query,
  where,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { WeightHistoryItem, WeightRecord, WeightTrend } from '../types/weight';
import { formatLocalDate } from '../utils/dateUtils';

export const WEIGHT_COLLECTION = 'weight_tracker';

/**
 * Validates that Firebase Auth has confirmed the user's session before querying Firestore.
 * Returns the guaranteed, authenticated user's UID (auth.currentUser.uid).
 */
function assertAuthenticatedUser(userId: string): string {
  if (!userId) {
    throw new Error('User ID is required to execute weight tracker operations.');
  }
  const currentAuth = auth.currentUser;
  if (!currentAuth) {
    throw new Error('Missing or insufficient permissions: User is not authenticated.');
  }
  if (currentAuth.uid !== userId) {
    throw new Error('Missing or insufficient permissions: User ID mismatch.');
  }
  return currentAuth.uid;
}

/**
 * Deterministic document ID enforcing the unique (userId, date) constraint in Firestore.
 * A user can only ever have one document per calendar date.
 */
export function getWeightDocId(userId: string, date: string): string {
  return `${userId}_${date}`;
}

/**
 * Computes weight history items with latest-first ordering and change vs. previous recorded entry.
 */
export function computeWeightHistory(records: WeightRecord[]): WeightHistoryItem[] {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));

  return sorted.map((record, index) => {
    const previousRecord = sorted[index + 1];
    if (!previousRecord) {
      return {
        ...record,
        change: null,
        trend: 'initial' as WeightTrend,
      };
    }

    const diff = Number((record.weight - previousRecord.weight).toFixed(2));
    let trend: WeightTrend = 'same';
    if (diff > 0) {
      trend = 'up';
    } else if (diff < 0) {
      trend = 'down';
    }

    return {
      ...record,
      change: diff,
      trend,
    };
  });
}

/**
 * Records the logged-in user's weight for today.
 * Uses a Firestore transaction on the deterministic `${userId}_${date}` document ID
 * so the one-entry-per-day rule is enforced atomically at the database level.
 */
export async function addWeightForToday(
  userId: string,
  weightInput: number,
  dateStr: string = formatLocalDate(new Date())
): Promise<WeightRecord> {
  const authUid = assertAuthenticatedUser(userId);

  if (!Number.isFinite(weightInput) || weightInput < 40 || weightInput > 150) {
    throw new Error('please enter a valid weight');
  }

  const normalizedWeight = Number(weightInput.toFixed(2));
  const docId = getWeightDocId(authUid, dateStr);
  const docRef = doc(db, WEIGHT_COLLECTION, docId);

  await runTransaction(db, async (transaction) => {
    const existingSnap = await transaction.get(docRef);
    if (existingSnap.exists()) {
      throw new Error('You have already recorded your weight for today.');
    }

    transaction.set(docRef, {
      _id: docId,
      userId: authUid,
      date: dateStr,
      weight: normalizedWeight,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  return {
    _id: docId,
    userId: authUid,
    date: dateStr,
    weight: normalizedWeight,
  };
}

/**
 * Fetches all weight records belonging to the logged-in user, latest first,
 * with weight change calculated against the previous recorded entry.
 */
export async function getUserWeightHistory(userId: string): Promise<WeightHistoryItem[]> {
  const authUid = assertAuthenticatedUser(userId);

  const weightRef = collection(db, WEIGHT_COLLECTION);
  const q = query(weightRef, where('userId', '==', authUid));
  const snapshot = await getDocs(q);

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

  return computeWeightHistory(records);
}

