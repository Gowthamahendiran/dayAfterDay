import {
  collection, doc, getDoc, getDocs, query, runTransaction, serverTimestamp, where,
  type DocumentData,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import type { WeightHistoryFilter, WeightHistoryItem, WeightRecord } from '../types/weight';
import { formatLocalDate } from '../utils/localDate';
import {
  computeWeightHistory, filterWeightHistory, isValidWeight, isWeightDate, weightCollectionPath, weightDocumentPath, weightWrite,
} from './weightDomain';

export { computeWeightHistory } from './weightDomain';

function authenticatedUid(userId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== userId) throw new Error('Sign in to access your weight history.');
  return uid;
}

function weightCollection() {
  return collection(db, ...weightCollectionPath());
}

function readRecord(data: DocumentData, id: string, uid: string): WeightRecord | null {
  if (data.userId !== uid || !isWeightDate(data.date) || id !== uid + '_' + data.date ||
      !isValidWeight(data.weight) || (data.unit != null && data.unit !== 'kg')) return null;
  return { userId: uid, date: data.date, weight: data.weight, unit: 'kg', createdAt: data.createdAt, updatedAt: data.updatedAt };
}

/** Create or replace the day's weight, retaining the original creation timestamp. */
export async function addWeightForToday(
  userId: string,
  weightInput: number,
  dateStr: string = formatLocalDate(new Date()),
): Promise<WeightRecord> {
  const uid = authenticatedUid(userId);
  if (!isWeightDate(dateStr)) throw new Error('Enter a valid calendar date.');
  const ref = doc(db, ...weightDocumentPath(uid, dateStr));
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(ref);
    if (existing.exists() && existing.data().userId !== uid) throw new Error('Weight record owner does not match.');
    const data = { userId: uid, ...weightWrite(dateStr, weightInput, existing.exists(), serverTimestamp) };
    if (existing.exists()) transaction.update(ref, data);
    else transaction.set(ref, data);
  });
  return { userId: uid, date: dateStr, weight: weightInput, unit: 'kg' };
}

export async function getTodayWeight(userId: string): Promise<WeightRecord | null> {
  const uid = authenticatedUid(userId);
  const date = formatLocalDate(new Date());
  const snapshot = await getDoc(doc(db, ...weightDocumentPath(uid, date)));
  return snapshot.exists() ? readRecord(snapshot.data(), snapshot.id, uid) : null;
}

/** Seven and thirty days include today. The default returns all recorded dates. */
export async function getUserWeightHistory(
  userId: string, filter: WeightHistoryFilter = 'all',
): Promise<WeightHistoryItem[]> {
  const uid = authenticatedUid(userId);
  // A single-field query avoids requiring a composite userId/date index.
  const snapshot = await getDocs(query(weightCollection(), where('userId', '==', uid)));
  const records: WeightRecord[] = [];
  snapshot.forEach(entry => {
    const record = readRecord(entry.data(), entry.id, uid);
    if (record) records.push(record);
  });
  return computeWeightHistory(filterWeightHistory(records, filter));
}
