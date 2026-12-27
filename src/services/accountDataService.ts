import { collection, doc, getDocFromServer, getDocsFromServer, query, runTransaction, where } from 'firebase/firestore';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { auth, db } from '../config/firebase';
import { createAccountWorkbook, exportValue, type AccountExportRecord } from './accountWorkbook';

const collections = [
  'noteFolders', 'noteChecklistItems', 'weight_tracker', 'workoutPlans', 'workoutSchedules',
  'workoutSessions', 'tasks', 'taskCompletions',
];
const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export type AccountBackup = { uid: string; records: AccountExportRecord[]; deletePaths: string[] };

function requireUser(uid: string) {
  if (!uid || auth.currentUser?.uid !== uid) throw new Error('Sign in again to manage your data.');
}

export async function collectAccountData(uid: string): Promise<AccountBackup> {
  requireUser(uid);
  const records = new Map<string, AccountExportRecord>();
  const deletePaths = new Set<string>();
  const add = (path: string, data: Record<string, unknown>, remove = true) => {
    records.set(path, { path, data });
    if (remove) deletePaths.add(path);
  };
  const profile = await getDocFromServer(doc(db, 'userTable', uid));
  if (profile.exists()) add(profile.ref.path, profile.data(), false);
  const roots = await Promise.all(collections.map(name =>
    getDocsFromServer(query(collection(db, name), where('userId', '==', uid)))));
  for (const snapshot of roots) for (const entry of snapshot.docs) add(entry.ref.path, entry.data());

  const previousWeights = await getDocsFromServer(collection(db, 'userTable', uid, 'weight_tracker'));
  for (const entry of previousWeights.docs) add(entry.ref.path, entry.data());
  const sessions = roots[collections.indexOf('workoutSessions')];
  for (const session of sessions.docs) {
    const exercises = await getDocsFromServer(collection(db, session.ref.path, 'exercises'));
    for (const exercise of exercises.docs) {
      if (exercise.data().userId !== uid) throw new Error('A workout contains data that could not be included safely.');
      add(exercise.ref.path, exercise.data());
      const sets = await getDocsFromServer(collection(db, exercise.ref.path, 'sets'));
      for (const set of sets.docs) {
        if (set.data().userId !== uid) throw new Error('A workout contains data that could not be included safely.');
        add(set.ref.path, set.data());
      }
    }
  }
  requireUser(uid);
  return { uid, records: [...records.values()].sort((a, b) => a.path.localeCompare(b.path)),
    deletePaths: [...deletePaths].sort((a, b) => b.split('/').length - a.split('/').length || a.localeCompare(b)) };
}

export async function downloadAccountWorkbook(backup: AccountBackup) {
  requireUser(backup.uid);
  const bytes = createAccountWorkbook(backup.records);
  const name = 'DayAfterDay-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.xlsx';
  if (Platform.OS === 'web') {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: mime, UTI: 'org.openxmlformats.spreadsheetml.sheet' });
}

const fingerprint = (data: Record<string, unknown>) => JSON.stringify(exportValue(data));

/** Delete only the documents included in the confirmed export. */
export async function deleteBackedUpAccountData(backup: AccountBackup) {
  requireUser(backup.uid);
  const current = await collectAccountData(backup.uid);
  const expected = new Map(backup.records.map(record => [record.path, fingerprint(record.data)]));
  const currentData = new Map(current.records.map(record => [record.path, fingerprint(record.data)]));
  if (current.deletePaths.length !== backup.deletePaths.length ||
      current.deletePaths.some(path => !backup.deletePaths.includes(path) || currentData.get(path) !== expected.get(path)))
    throw new Error('Your data changed after the export. Export a fresh backup before deleting.');
  for (let i = 0; i < backup.deletePaths.length; i += 200) {
    requireUser(backup.uid);
    const paths = backup.deletePaths.slice(i, i + 200);
    await runTransaction(db, async tx => {
      const refs = paths.map(path => doc(db, path));
      const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
      for (let j = 0; j < refs.length; j++) {
        const snapshot = snapshots[j];
        if (!snapshot.exists() || fingerprint(snapshot.data()) !== expected.get(paths[j]))
          throw new Error('Data changed during deletion. Export a fresh backup and try again.');
      }
      refs.forEach(ref => tx.delete(ref));
    });
  }
}
