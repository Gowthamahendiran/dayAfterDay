import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../config/firebase';
import { UserRecord } from '../services/authService';
import {
  NOTE_FOLDERS_COLLECTION,
  NOTE_ITEMS_COLLECTION,
  createNoteFolder,
  renameNoteFolder,
  deleteNoteFolder,
  createChecklistItem,
  updateChecklistItem,
  deleteChecklistItem,
  completeChecklistItem,
  sortChecklistItems,
  sortNoteFolders,
} from '../services/noteService';
import { NoteChecklistItem, NoteFolder, NoteFolderWithStats } from '../types/note';

interface NoteContextValue {
  folders: NoteFolderWithStats[];
  items: NoteChecklistItem[];
  loading: boolean;
  error: string | null;
  getItemsForFolder: (folderId: string) => NoteChecklistItem[];
  createFolder: (name: string) => Promise<NoteFolder>;
  renameFolder: (folderId: string, newName: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;
  addItem: (folderId: string, text: string) => Promise<NoteChecklistItem>;
  editItem: (itemId: string, newText: string) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  completeItem: (itemId: string) => Promise<void>;
}

const NoteContext = createContext<NoteContextValue | undefined>(undefined);

interface NoteProviderProps {
  user: UserRecord | null;
  children: React.ReactNode;
}

export const NoteProvider: React.FC<NoteProviderProps> = ({ user, children }) => {
  const [rawFolders, setRawFolders] = useState<NoteFolder[]>([]);
  const [items, setItems] = useState<NoteChecklistItem[]>([]);
  const [foldersLoaded, setFoldersLoaded] = useState<boolean>(false);
  const [itemsLoaded, setItemsLoaded] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = user?.userId;
    if (!userId || !auth.currentUser || auth.currentUser.uid !== userId) {
      setRawFolders([]);
      setItems([]);
      setFoldersLoaded(true);
      setItemsLoaded(true);
      setError(null);
      return;
    }

    setFoldersLoaded(false);
    setItemsLoaded(false);
    setError(null);

    const foldersQ = query(
      collection(db, NOTE_FOLDERS_COLLECTION),
      where('userId', '==', userId)
    );
    const itemsQ = query(
      collection(db, NOTE_ITEMS_COLLECTION),
      where('userId', '==', userId)
    );

    const unsubFolders = onSnapshot(
      foldersQ,
      (snapshot) => {
        const list: NoteFolder[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            name: data.name || 'Untitled Folder',
            userId: data.userId,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          });
        });
        setRawFolders(sortNoteFolders(list));
        setFoldersLoaded(true);
        setError(null);
      },
      (err) => {
        console.error('[NoteProvider] Folders snapshot error:', err);
        setError(err?.message || 'Unable to load note folders.');
        setFoldersLoaded(true);
      }
    );

    const unsubItems = onSnapshot(
      itemsQ,
      (snapshot) => {
        const list: NoteChecklistItem[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data({ serverTimestamps: 'estimate' });
          list.push({
            id: docSnap.id,
            folderId: data.folderId,
            userId: data.userId,
            text: data.text || '',
            completed: data.completed === true,
            createdAt: data.createdAt,
            completedAt: data.completedAt || null,
            updatedAt: data.updatedAt,
          });
        });
        setItems(list);
        setItemsLoaded(true);
        setError(null);
      },
      (err) => {
        console.error('[NoteProvider] Items snapshot error:', err);
        setError(err?.message || 'Unable to load checklist items.');
        setItemsLoaded(true);
      }
    );

    return () => {
      unsubFolders();
      unsubItems();
    };
  }, [user?.userId]);

  const loading = !foldersLoaded || !itemsLoaded;

  const folders: NoteFolderWithStats[] = useMemo(() => {
    const statsMap = new Map<string, { total: number; completed: number }>();
    for (const item of items) {
      const current = statsMap.get(item.folderId) || { total: 0, completed: 0 };
      current.total += 1;
      if (item.completed) {
        current.completed += 1;
      }
      statsMap.set(item.folderId, current);
    }

    return rawFolders.map((folder) => {
      const stats = statsMap.get(folder.id) || { total: 0, completed: 0 };
      const percentage =
        stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;
      return {
        ...folder,
        totalCount: stats.total,
        completedCount: stats.completed,
        percentage,
      };
    });
  }, [rawFolders, items]);

  const getItemsForFolder = useCallback(
    (folderId: string) => {
      const folderItems = items.filter((item) => item.folderId === folderId);
      return sortChecklistItems(folderItems);
    },
    [items]
  );

  const createFolder = useCallback(
    async (name: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      return createNoteFolder(user.userId, name);
    },
    [user?.userId]
  );

  const renameFolder = useCallback(
    async (folderId: string, newName: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      await renameNoteFolder(user.userId, folderId, newName);
    },
    [user?.userId]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      await deleteNoteFolder(user.userId, folderId);
    },
    [user?.userId]
  );

  const addItem = useCallback(
    async (folderId: string, text: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      return createChecklistItem(user.userId, folderId, text);
    },
    [user?.userId]
  );

  const editItem = useCallback(
    async (itemId: string, newText: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      await updateChecklistItem(user.userId, itemId, newText);
    },
    [user?.userId]
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      await deleteChecklistItem(user.userId, itemId);
    },
    [user?.userId]
  );

  const completeItem = useCallback(
    async (itemId: string) => {
      if (!user?.userId) throw new Error('User is not authenticated.');
      await completeChecklistItem(user.userId, itemId);
    },
    [user?.userId]
  );

  return (
    <NoteContext.Provider
      value={{
        folders,
        items,
        loading,
        error,
        getItemsForFolder,
        createFolder,
        renameFolder,
        deleteFolder,
        addItem,
        editItem,
        removeItem,
        completeItem,
      }}
    >
      {children}
    </NoteContext.Provider>
  );
};

export function useNotes(): NoteContextValue {
  const ctx = useContext(NoteContext);
  if (!ctx) {
    throw new Error('useNotes must be used within a NoteProvider');
  }
  return ctx;
}

