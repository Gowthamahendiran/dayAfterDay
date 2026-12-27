import { isValidWeight, isWeightDate, weightDocumentPath } from '../src/services/weightDomain.ts';

export function planWeightMigration(documents, uid, isTimestamp) {
  const skipped = [];
  const candidates = [];
  const normalize = [];
  const canonical = new Set();
  const groups = new Map();
  for (const { id, source, data } of documents) {
    if (source === 'root' && isWeightDate(data.date) && id === weightDocumentPath(uid, data.date)[1]) {
      canonical.add(data.date);
    }
  }
  for (const entry of documents) {
    const { id, source, data } = entry;
    const label = source + '/' + id;
    if ((source === 'root' && data.userId !== uid) ||
        (data.userId != null && data.userId !== uid) || !isWeightDate(data.date) ||
        (source === 'subcollection' && id !== data.date)) {
      skipped.push({ id: label, reason: 'Invalid owner or date' });
      continue;
    }
    if (!isValidWeight(data.weight) || (data.unit != null && data.unit !== 'kg') ||
        !isTimestamp(data.createdAt) || !isTimestamp(data.updatedAt)) {
      skipped.push({ id: label, reason: 'Invalid weight, unit or timestamps' });
      continue;
    }
    if (source === 'root' && id === weightDocumentPath(uid, data.date)[1]) {
      if (data.unit == null) normalize.push({ id, date: data.date });
      continue;
    }
    if (canonical.has(data.date)) {
      skipped.push({ id: label, reason: 'Canonical root document already exists' });
      continue;
    }
    const group = groups.get(data.date) || [];
    group.push(entry);
    groups.set(data.date, group);
  }
  for (const [date, group] of groups) {
    if (group.length !== 1) {
      for (const entry of group) skipped.push({ id: entry.source + '/' + entry.id, reason: 'Multiple source records for date' });
      continue;
    }
    const { id, source, data } = group[0];
    candidates.push({ id: source + '/' + id, data: {
      userId: uid, date, weight: data.weight, unit: 'kg', createdAt: data.createdAt, updatedAt: data.updatedAt,
    } });
  }
  return { candidates, skipped, normalize };
}
