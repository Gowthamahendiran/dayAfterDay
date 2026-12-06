export interface NoteFolder {
  id: string;
  name: string;
  userId: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface NoteChecklistItem {
  id: string;
  folderId: string;
  userId: string;
  text: string;
  completed: boolean;
  createdAt?: any;
  completedAt?: any;
  updatedAt?: any;
}

export interface NoteFolderWithStats extends NoteFolder {
  totalCount: number;
  completedCount: number;
  percentage: number;
}

