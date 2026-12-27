import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { isValidWeight } from './weightDomain';
import type { WeightGoalFields } from '../types/weight';

function userGoalRef(userId: string) {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== userId) throw new Error('Sign in to save your weight goal.');
  return doc(db, 'userTable', uid);
}

export async function saveWeightGoal(userId: string, goal: number): Promise<void> {
  if (!isValidWeight(goal)) throw new Error('Enter a weight greater than 0 and below 500 kg.');
  const fields: WeightGoalFields = { weightGoal: goal, weightGoalUnit: 'kg' };
  await setDoc(userGoalRef(userId), fields, { merge: true });
}

/** Copy a previously local goal only when the profile has no saved goal yet. */
export async function loadWeightGoal(userId: string, legacyGoal: unknown): Promise<number | null> {
  const ref = userGoalRef(userId);
  if (isValidWeight(legacyGoal)) {
    return runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      const stored = snapshot.data()?.weightGoal;
      if (stored !== undefined) return isValidWeight(stored) ? stored : null;
      transaction.set(ref, { weightGoal: legacyGoal, weightGoalUnit: 'kg' }, { merge: true });
      return legacyGoal;
    });
  }
  const snapshot = await getDoc(ref);
  const goal = snapshot.data()?.weightGoal;
  return isValidWeight(goal) ? goal : null;
}
