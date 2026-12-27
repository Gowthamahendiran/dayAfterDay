import { parseArgs } from 'node:util';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, query, where, runTransaction, Timestamp, terminate } from 'firebase/firestore';
import { planWeightMigration } from './weight-migration-plan.mjs';
import { weightDocumentPath } from '../src/services/weightDomain.ts';

const { values } = parseArgs({ options: {
  project: { type: 'string' }, uid: { type: 'string' }, apply: { type: 'boolean', default: false },
} });
const { WEIGHT_MIGRATION_API_KEY: apiKey, WEIGHT_MIGRATION_EMAIL: email,
  WEIGHT_MIGRATION_PASSWORD: password } = process.env;
if (!values.project || !values.uid || !apiKey || !email || !password) {
  console.error('Provide --project, --uid and the environment variables described in the migration guide.');
  process.exit(1);
}

const app = initializeApp({ projectId: values.project, apiKey });
const auth = getAuth(app);
const db = getFirestore(app);
try {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  if (user.uid !== values.uid) throw new Error('Signed-in account does not match --uid.');
  const [root, previous] = await Promise.all([
    getDocs(query(collection(db, 'weight_tracker'), where('userId', '==', user.uid))),
    getDocs(collection(db, 'userTable', user.uid, 'weight_tracker')),
  ]);
  const documents = [
    ...root.docs.map(d => ({ id: d.id, source: 'root', data: d.data() })),
    ...previous.docs.map(d => ({ id: d.id, source: 'subcollection', data: d.data() })),
  ];
  const isTimestamp = value => value instanceof Timestamp;
  const { candidates, skipped, normalize } = planWeightMigration(documents, user.uid, isTimestamp);
  let copied = 0, available = 0, normalized = 0;
  for (const item of normalize) {
    if (!values.apply) { console.log('Would add kg unit to:', item.id); continue; }
    const ref = doc(db, ...weightDocumentPath(user.uid, item.date));
    const changed = await runTransaction(db, async tx => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists()) return false;
      const plan = planWeightMigration([{ id: snapshot.id, source: 'root', data: snapshot.data() }], user.uid, isTimestamp);
      if (!plan.normalize.length) return false;
      tx.update(ref, { unit: 'kg' });
      return true;
    });
    if (changed) normalized++;
  }
  for (const candidate of candidates) {
    const ref = doc(db, ...weightDocumentPath(user.uid, candidate.data.date));
    if (values.apply) {
      const created = await runTransaction(db, async tx => {
        if ((await tx.get(ref)).exists()) return false;
        tx.set(ref, candidate.data);
        return true;
      });
      if (created) copied++;
      else skipped.push({ id: candidate.id, reason: 'Destination already exists' });
    } else if ((await getDoc(ref)).exists()) {
      skipped.push({ id: candidate.id, reason: 'Destination already exists' });
    } else available++;
  }
  for (const entry of skipped) console.log('Skipped:', entry.id, entry.reason);
  console.log(JSON.stringify({ mode: values.apply ? 'apply' : 'dry-run', root: root.size,
    previousSubcollection: previous.size, available, copied, unitUpdatesPlanned: normalize.length, normalized, skipped: skipped.length }));
} catch (error) {
  console.error('Migration stopped:', error.message);
  process.exitCode = 1;
} finally {
  await signOut(auth).catch(() => {});
  await terminate(db);
  await deleteApp(app);
}
