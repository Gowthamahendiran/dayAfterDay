import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { NoteChecklistItem, NoteFolder } from '../types/note';

export const NOTE_FOLDERS_COLLECTION = 'noteFolders';
export const NOTE_ITEMS_COLLECTION = 'noteChecklistItems';

/**
 * Validates that Firebase Auth has confirmed the user's session before querying Firestore.
 * Returns the guaranteed, authenticated user's UID (auth.currentUser.uid).
 */
function assertAuthenticatedUser(userId: string): string {
  if (!userId) {
    throw new Error('User ID is required to execute notes operations.');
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

function getTimestampMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  return 0;
}

/**
 * Sorts checklist items so pending items appear first (oldest to newest),
 * followed automatically by completed items below them.
 */
export function sortChecklistItems(items: NoteChecklistItem[]): NoteChecklistItem[] {
  return [...items].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (!a.completed) {
      return getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt);
    }
    return getTimestampMillis(a.completedAt) - getTimestampMillis(b.completedAt);
  });
}

/**
 * Sorts folders newest-first by createdAt.
 */
export function sortNoteFolders(folders: NoteFolder[]): NoteFolder[] {
  return [...folders].sort(
    (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
  );
}

/**
 * Creates a new note folder for the authenticated user.
 */
export async function createNoteFolder(userId: string, name: string): Promise<NoteFolder> {
  const authUid = assertAuthenticatedUser(userId);
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new Error('Folder name cannot be empty.');
  }
  if (trimmedName.length > 60) {
    throw new Error('Folder name cannot exceed 60 characters.');
  }

  const foldersRef = collection(db, NOTE_FOLDERS_COLLECTION);
  const newDocRef = doc(foldersRef);

  const now = new Date();
  await setDoc(newDocRef, {
    userId: authUid,
    name: trimmedName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: newDocRef.id,
    userId: authUid,
    name: trimmedName,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Renames an existing note folder owned by the authenticated user.
 */
export async function renameNoteFolder(
  userId: string,
  folderId: string,
  newName: string
): Promise<void> {
  const authUid = assertAuthenticatedUser(userId);
  const trimmedName = newName.trim();
  if (!trimmedName) {
    throw new Error('Folder name cannot be empty.');
  }
  if (trimmedName.length > 60) {
    throw new Error('Folder name cannot exceed 60 characters.');
  }

  const folderRef = doc(db, NOTE_FOLDERS_COLLECTION, folderId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(folderRef);
    if (!snap.exists()) {
      throw new Error('Folder not found.');
    }
    if (snap.data().userId !== authUid) {
      throw new Error('Missing or insufficient permissions: You do not own this folder.');
    }

    transaction.update(folderRef, {
      name: trimmedName,
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Deletes a note folder and all checklist items belonging to it.
 */
export async function deleteNoteFolder(userId: string, folderId: string): Promise<void> {
  const authUid = assertAuthenticatedUser(userId);

  const folderRef = doc(db, NOTE_FOLDERS_COLLECTION, folderId);
  const folderSnap = await getDoc(folderRef);
  if (!folderSnap.exists()) {
    throw new Error('Folder not found.');
  }
  if (folderSnap.data().userId !== authUid) {
    throw new Error('Missing or insufficient permissions: You do not own this folder.');
  }

  const itemsRef = collection(db, NOTE_ITEMS_COLLECTION);
  const q = query(
    itemsRef,
    where('userId', '==', authUid),
    where('folderId', '==', folderId)
  );
  const itemsSnap = await getDocs(q);

  // Firestore batches support up to 500 operations per batch
  const docsToDelete = [folderRef, ...itemsSnap.docs.map((d) => d.ref)];
  const CHUNK_SIZE = 450;
  for (let i = 0; i < docsToDelete.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = docsToDelete.slice(i, i + CHUNK_SIZE);
    chunk.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

/**
 * Adds a new pending checklist item to a folder owned by the authenticated user.
 */
export async function createChecklistItem(
  userId: string,
  folderId: string,
  text: string
): Promise<NoteChecklistItem> {
  const authUid = assertAuthenticatedUser(userId);
  const trimmedText = text.trim();
  if (!trimmedText) {
    throw new Error('Checklist item cannot be empty.');
  }
  if (trimmedText.length > 200) {
    throw new Error('Checklist item cannot exceed 200 characters.');
  }

  const folderRef = doc(db, NOTE_FOLDERS_COLLECTION, folderId);
  const folderSnap = await getDoc(folderRef);
  if (!folderSnap.exists()) {
    throw new Error('Folder not found.');
  }
  if (folderSnap.data().userId !== authUid) {
    throw new Error('Missing or insufficient permissions: You do not own this folder.');
  }

  const itemsRef = collection(db, NOTE_ITEMS_COLLECTION);
  const newItemRef = doc(itemsRef);
  const now = new Date();

  await setDoc(newItemRef, {
    folderId,
    userId: authUid,
    text: trimmedText,
    completed: false,
    createdAt: serverTimestamp(),
    completedAt: null,
    updatedAt: serverTimestamp(),
  });

  return {
    id: newItemRef.id,
    folderId,
    userId: authUid,
    text: trimmedText,
    completed: false,
    createdAt: now,
    completedAt: null,
    updatedAt: now,
  };
}

/**
 * Updates the text of a pending checklist item.
 * Enforces that completed items cannot be edited.
 */
export async function updateChecklistItem(
  userId: string,
  itemId: string,
  newText: string
): Promise<void> {
  const authUid = assertAuthenticatedUser(userId);
  const trimmedText = newText.trim();
  if (!trimmedText) {
    throw new Error('Checklist item cannot be empty.');
  }
  if (trimmedText.length > 200) {
    throw new Error('Checklist item cannot exceed 200 characters.');
  }

  const itemRef = doc(db, NOTE_ITEMS_COLLECTION, itemId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(itemRef);
    if (!snap.exists()) {
      throw new Error('Checklist item not found.');
    }
    const data = snap.data();
    if (data.userId !== authUid) {
      throw new Error('Missing or insufficient permissions: You do not own this item.');
    }
    if (data.completed === true) {
      throw new Error('Completed checklist items cannot be edited.');
    }

    transaction.update(itemRef, {
      text: trimmedText,
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Deletes a pending checklist item.
 * Enforces that completed items cannot be deleted.
 */
export async function deleteChecklistItem(userId: string, itemId: string): Promise<void> {
  const authUid = assertAuthenticatedUser(userId);
  const itemRef = doc(db, NOTE_ITEMS_COLLECTION, itemId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(itemRef);
    if (!snap.exists()) {
      throw new Error('Checklist item not found.');
    }
    const data = snap.data();
    if (data.userId !== authUid) {
      throw new Error('Missing or insufficient permissions: You do not own this item.');
    }
    if (data.completed === true) {
      throw new Error('Completed checklist items cannot be deleted.');
    }

    transaction.delete(itemRef);
  });
}

/**
 * Permanently marks a checklist item as completed.
 * Enforces irreversible completion at the backend/database level via a Firestore transaction:
 * once completed is true, it can never be reverted or re-completed.
 */
export async function completeChecklistItem(userId: string, itemId: string): Promise<void> {
  const authUid = assertAuthenticatedUser(userId);
  const itemRef = doc(db, NOTE_ITEMS_COLLECTION, itemId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(itemRef);
    if (!snap.exists()) {
      throw new Error('Checklist item not found.');
    }
    const data = snap.data();
    if (data.userId !== authUid) {
      throw new Error('Missing or insufficient permissions: You do not own this item.');
    }
    if (data.completed === true) {
      throw new Error('This checklist item is already permanently completed.');
    }

    transaction.update(itemRef, {
      completed: true,
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

