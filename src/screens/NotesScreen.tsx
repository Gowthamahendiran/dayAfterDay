import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { UserRecord } from '../services/authService';
import { useNotes } from '../context/NoteContext';
import { NoteChecklistItem, NoteFolderWithStats } from '../types/note';
import { ConfirmDialogModal } from '../components/ConfirmDialogModal';
import { FolderFormModal } from '../components/FolderFormModal';
import { Toast } from '../components/Toast';
import { styles } from '../styles/notes.styles';

interface NotesScreenProps {
  user: UserRecord | null;
  onRegisterBackHandler?: (handler: (() => boolean) | null) => void;
}

type ConfirmState =
  | { type: 'delete-folder'; folder: NoteFolderWithStats }
  | { type: 'complete-item'; item: NoteChecklistItem }
  | null;

type FolderModalState =
  | { mode: 'create' }
  | { mode: 'rename'; folder: NoteFolderWithStats }
  | null;

export const NotesScreen: React.FC<NotesScreenProps> = ({
  onRegisterBackHandler,
}) => {
  const { width } = useWindowDimensions();
  const isWideScreen = width >= 680;

  const {
    folders,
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
  } = useNotes();

  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [folderModal, setFolderModal] = useState<FolderModalState>(null);
  const [folderModalLoading, setFolderModalLoading] = useState<boolean>(false);

  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmLoading, setConfirmLoading] = useState<boolean>(false);

  const [newItemText, setNewItemText] = useState<string>('');
  const [isNewItemFocused, setIsNewItemFocused] = useState<boolean>(false);
  const [addingItem, setAddingItem] = useState<boolean>(false);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string>('');
  const [toastType, setToastType] = useState<'error' | 'success' | 'info'>('info');

  const selectedFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) || null,
    [folders, selectedFolderId]
  );

  // If the currently viewed folder was deleted, return to folder list
  useEffect(() => {
    if (selectedFolderId && !loading && !selectedFolder) {
      setSelectedFolderId(null);
      setSelectedItemId(null);
    }
  }, [selectedFolderId, selectedFolder, loading]);

  // Register hardware back button handler for nested Notes navigation and modals
  useEffect(() => {
    if (!onRegisterBackHandler) return;

    const handleBack = () => {
      if (confirmState) {
        if (!confirmLoading) setConfirmState(null);
        return true;
      }
      if (folderModal) {
        if (!folderModalLoading) setFolderModal(null);
        return true;
      }
      if (editingItemId) {
        if (!savingEdit) {
          setEditingItemId(null);
          setEditingText('');
        }
        return true;
      }
      if (selectedItemId) {
        setSelectedItemId(null);
        return true;
      }
      if (selectedFolderId) {
        setSelectedFolderId(null);
        setEditingItemId(null);
        setEditingText('');
        setSelectedItemId(null);
        setNewItemText('');
        return true;
      }
      return false;
    };

    onRegisterBackHandler(handleBack);
    return () => {
      onRegisterBackHandler(null);
    };
  }, [
    onRegisterBackHandler,
    confirmState,
    confirmLoading,
    folderModal,
    folderModalLoading,
    editingItemId,
    savingEdit,
    selectedItemId,
    selectedFolderId,
  ]);

  const folderItems = useMemo(() => {
    if (!selectedFolder) return [];
    return getItemsForFolder(selectedFolder.id);
  }, [selectedFolder, getItemsForFolder]);

  const pendingItems = useMemo(
    () => folderItems.filter((item) => !item.completed),
    [folderItems]
  );
  const completedItems = useMemo(
    () => folderItems.filter((item) => item.completed),
    [folderItems]
  );

  const showToast = (msg: string, type: 'error' | 'success' | 'info' = 'error') => {
    setToastType(type);
    setToastMessage(msg);
  };

  const handleFolderFormSubmit = async (name: string) => {
    if (!folderModal) return;
    setFolderModalLoading(true);
    try {
      if (folderModal.mode === 'create') {
        await createFolder(name);
        showToast('Folder created.', 'success');
      } else {
        await renameFolder(folderModal.folder.id, name);
        showToast('Folder renamed.', 'success');
      }
      setFolderModal(null);
    } catch (err: any) {
      showToast(err?.message || 'Unable to save folder.');
    } finally {
      setFolderModalLoading(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      if (confirmState.type === 'delete-folder') {
        const targetId = confirmState.folder.id;
        await deleteFolder(targetId);
        if (selectedFolderId === targetId) {
          setSelectedFolderId(null);
        }
        showToast('Folder deleted.', 'success');
      } else if (confirmState.type === 'complete-item') {
        await completeItem(confirmState.item.id);
        if (editingItemId === confirmState.item.id) {
          setEditingItemId(null);
          setEditingText('');
        }
        showToast('Item permanently completed.', 'success');
      }
      setConfirmState(null);
    } catch (err: any) {
      showToast(err?.message || 'Action failed.');
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleAddItem = async () => {
    if (!selectedFolder) return;
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    setAddingItem(true);
    try {
      await addItem(selectedFolder.id, trimmed);
      setNewItemText('');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add checklist item.');
    } finally {
      setAddingItem(false);
    }
  };

  const handleStartEdit = (item: NoteChecklistItem) => {
    if (item.completed) return;
    setSelectedItemId(null);
    setEditingItemId(item.id);
    setEditingText(item.text);
  };

  const handleCancelEdit = () => {
    setEditingItemId(null);
    setEditingText('');
  };

  const handleSaveEdit = async (itemId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed) {
      showToast('Checklist item cannot be empty.');
      return;
    }
    setSavingEdit(true);
    try {
      await editItem(itemId, trimmed);
      setEditingItemId(null);
      setEditingText('');
    } catch (err: any) {
      showToast(err?.message || 'Unable to update item.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeletePendingItem = async (item: NoteChecklistItem) => {
    if (item.completed) return;
    setSelectedItemId(null);
    try {
      await removeItem(item.id);
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete item.');
    }
  };

  const formatItemTimestamp = (ts: any): string => {
    if (!ts) return '';
    try {
      const date: Date =
        typeof ts.toDate === 'function'
          ? ts.toDate()
          : typeof ts.seconds === 'number'
          ? new Date(ts.seconds * 1000)
          : ts instanceof Date
          ? ts
          : new Date(ts);
      if (Number.isNaN(date.getTime())) return '';
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const month = months[date.getMonth()];
      const day = String(date.getDate()).padStart(2, '0');
      const year = date.getFullYear();
      let hours = date.getHours();
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      if (hours === 0) hours = 12;
      const hoursStr = String(hours).padStart(2, '0');
      const minsStr = String(date.getMinutes()).padStart(2, '0');
      return `${month} ${day}, ${year} • ${hoursStr}:${minsStr} ${ampm}`;
    } catch {
      return '';
    }
  };

  const renderChecklistItem = (item: NoteChecklistItem) => {
    const isEditing = !item.completed && editingItemId === item.id;
    const isSelected = !item.completed && !isEditing && selectedItemId === item.id;
    const createdLabel = formatItemTimestamp(item.createdAt);
    const completedLabel = item.completed ? formatItemTimestamp(item.completedAt) : '';

    return (
      <TouchableOpacity
        key={item.id}
        style={[
          styles.itemCard,
          item.completed && styles.itemCardCompleted,
          isSelected && styles.itemCardSelected,
        ]}
        activeOpacity={item.completed || isEditing ? 1 : 0.85}
        disabled={item.completed || isEditing}
        onPress={() =>
          setSelectedItemId((prev) => (prev === item.id ? null : item.id))
        }
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
      >
        <View style={styles.itemTopRow}>
          {/* Checkbox: interactive only while pending; permanently disabled once completed */}
          <TouchableOpacity
            style={styles.checkboxTouch}
            disabled={item.completed}
            activeOpacity={item.completed ? 1 : 0.7}
            onPress={() => {
              if (!item.completed) {
                setConfirmState({ type: 'complete-item', item });
              }
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.completed, disabled: item.completed }}
            accessibilityLabel={
              item.completed
                ? `${item.text}, completed`
                : `Mark ${item.text} as completed`
            }
          >
            <View
              style={[
                styles.checkbox,
                item.completed
                  ? styles.checkboxCompletedDisabled
                  : styles.checkboxPending,
              ]}
            >
              {item.completed && (
                <Ionicons name="checkmark" size={14} color="#ffffff" />
              )}
            </View>
          </TouchableOpacity>

          {isEditing ? (
            <View style={styles.inlineEditRow}>
              <View style={styles.inlineEditInputBox}>
                <TextInput
                  style={styles.inlineEditInput}
                  value={editingText}
                  onChangeText={setEditingText}
                  maxLength={200}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={() => handleSaveEdit(item.id)}
                  editable={!savingEdit}
                />
              </View>
              <TouchableOpacity
                style={styles.inlineSaveBtn}
                onPress={() => handleSaveEdit(item.id)}
                disabled={savingEdit}
                activeOpacity={0.8}
                accessibilityLabel="Save item"
              >
                {savingEdit ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Ionicons name="checkmark" size={18} color="#ffffff" />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.inlineCancelBtn}
                onPress={handleCancelEdit}
                disabled={savingEdit}
                activeOpacity={0.8}
                accessibilityLabel="Cancel editing"
              >
                <Ionicons name="close" size={18} color="#64748b" />
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.itemTextContainer}>
                <Text
                  style={[
                    styles.itemText,
                    item.completed && styles.itemTextCompleted,
                  ]}
                >
                  {item.text}
                </Text>
              </View>

              {item.completed ? (
                <View style={styles.completedBadge}>
                  <Ionicons name="lock-closed" size={12} color="#3b5178" />
                  <Text style={styles.completedBadgeText}>Done</Text>
                </View>
              ) : isSelected ? (
                <View style={styles.itemActionsRow}>
                  <TouchableOpacity
                    style={styles.itemActionBtn}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      handleStartEdit(item);
                    }}
                    activeOpacity={0.75}
                    accessibilityLabel={`Edit ${item.text}`}
                  >
                    <Ionicons name="pencil" size={15} color="#0f172a" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.itemActionBtn, styles.itemActionBtnDanger]}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      handleDeletePendingItem(item);
                    }}
                    activeOpacity={0.75}
                    accessibilityLabel={`Delete ${item.text}`}
                  >
                    <Ionicons name="trash-outline" size={15} color="#dc2626" />
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          )}
        </View>

        {(createdLabel || completedLabel) ? (
          <View style={styles.itemMetaRow}>
            {createdLabel ? (
              <View style={styles.itemMetaGroup}>
                <Ionicons name="calendar-outline" size={14} color="#64748b" />
                <Text style={styles.itemMetaText}>Created: {createdLabel}</Text>
              </View>
            ) : null}

            {createdLabel && completedLabel ? (
              <View style={styles.itemMetaDivider} />
            ) : null}

            {completedLabel ? (
              <View style={styles.itemMetaGroup}>
                <Ionicons name="checkmark-circle-outline" size={14} color="#64748b" />
                <Text style={styles.itemMetaText}>Completed: {completedLabel}</Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <Toast
        visible={Boolean(toastMessage)}
        message={toastMessage}
        type={toastType}
        onDismiss={() => setToastMessage('')}
      />

      {/* Header */}
      <View style={styles.stickyHeader}>
        <View style={styles.headerInner}>
          {selectedFolder ? (
            <>
              <View style={styles.detailHeaderLeft}>
                <TouchableOpacity
                  style={styles.backButton}
                  onPress={() => {
                    setSelectedFolderId(null);
                    setEditingItemId(null);
                    setNewItemText('');
                  }}
                  activeOpacity={0.75}
                  accessibilityLabel="Back to folders"
                >
                  <Ionicons name="chevron-back" size={20} color="#0f172a" />
                </TouchableOpacity>
                <Text style={styles.detailHeaderTitle} numberOfLines={1}>
                  {selectedFolder.name}
                </Text>
              </View>
              <View style={styles.detailHeaderActions}>
                <TouchableOpacity
                  style={styles.iconActionBtn}
                  onPress={() =>
                    setFolderModal({ mode: 'rename', folder: selectedFolder })
                  }
                  activeOpacity={0.75}
                  accessibilityLabel="Rename folder"
                >
                  <Ionicons name="pencil-outline" size={18} color="#475569" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.iconActionBtn, styles.iconActionBtnDanger]}
                  onPress={() =>
                    setConfirmState({ type: 'delete-folder', folder: selectedFolder })
                  }
                  activeOpacity={0.75}
                  accessibilityLabel="Delete folder"
                >
                  <Ionicons name="trash-outline" size={18} color="#ef4444" />
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.headerTitle}>Notes</Text>
              <TouchableOpacity
                style={styles.createFolderBtn}
                onPress={() => setFolderModal({ mode: 'create' })}
                activeOpacity={0.85}
                accessibilityLabel="Create Folder"
              >
                <Ionicons name="add" size={18} color="#ffffff" />
                <Text style={styles.createFolderBtnText}>Create Folder</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      {/* Main Content */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#007aff" />
          <Text style={styles.loadingText}>Loading your notes...</Text>
        </View>
      ) : error ? (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconCircle, { backgroundColor: '#fef2f2' }]}>
            <Ionicons name="alert-circle-outline" size={32} color="#ef4444" />
          </View>
          <Text style={styles.emptyTitle}>Unable to Load Notes</Text>
          <Text style={styles.emptySubtitle}>{error}</Text>
        </View>
      ) : selectedFolder ? (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Add Checklist Item */}
          <View style={styles.addItemRow}>
            <View
              style={[
                styles.inputBox,
                isNewItemFocused && styles.inputBoxFocused,
              ]}
            >
              <TextInput
                style={styles.textInput}
                value={newItemText}
                onChangeText={setNewItemText}
                placeholder="Add a checklist item..."
                placeholderTextColor="#94a3b8"
                maxLength={200}
                returnKeyType="done"
                onSubmitEditing={handleAddItem}
                onFocus={() => setIsNewItemFocused(true)}
                onBlur={() => setIsNewItemFocused(false)}
                editable={!addingItem}
              />
            </View>
            <TouchableOpacity
              style={[
                styles.addItemBtn,
                (!newItemText.trim() || addingItem) && styles.addItemBtnDisabled,
              ]}
              onPress={handleAddItem}
              disabled={!newItemText.trim() || addingItem}
              activeOpacity={0.85}
              accessibilityLabel="Add checklist item"
            >
              {addingItem ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="add" size={18} color="#ffffff" />
                  <Text style={styles.addItemBtnText}>Add</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Checklist Items */}
          {folderItems.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="checkbox-outline" size={32} color="#007aff" />
              </View>
              <Text style={styles.emptyTitle}>No checklist items yet</Text>
              <Text style={styles.emptySubtitle}>
                Add items above to start tracking your checklist inside "{selectedFolder.name}".
              </Text>
            </View>
          ) : (
            <>
              {pendingItems.length > 0 && (
                <>
                  <Text style={styles.sectionLabel}>
                    Pending ({pendingItems.length})
                  </Text>
                  {pendingItems.map(renderChecklistItem)}
                </>
              )}

              {completedItems.length > 0 && (
                <>
                  <Text
                    style={[
                      styles.sectionLabel,
                      pendingItems.length > 0 && { marginTop: 14 },
                    ]}
                  >
                    Completed ({completedItems.length})
                  </Text>
                  {completedItems.map(renderChecklistItem)}
                </>
              )}
            </>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {folders.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="folder-open-outline" size={34} color="#007aff" />
              </View>
              <Text style={styles.emptyTitle}>No note folders yet</Text>
              <Text style={styles.emptySubtitle}>
                Create a folder to organize checklists like shopping lists, packing lists, or project steps.
              </Text>
              <TouchableOpacity
                style={styles.emptyPrimaryBtn}
                onPress={() => setFolderModal({ mode: 'create' })}
                activeOpacity={0.85}
              >
                <Ionicons name="add" size={18} color="#ffffff" />
                <Text style={styles.emptyPrimaryBtnText}>Create Folder</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.foldersGrid}>
              {folders.map((folder) => (
                <TouchableOpacity
                  key={folder.id}
                  style={[
                    styles.folderCard,
                    isWideScreen ? styles.folderCardHalf : styles.folderCardFull,
                  ]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedFolderId(folder.id)}
                >
                  <View style={styles.folderCardTop}>
                    <View style={styles.folderTitleRow}>
                      <View style={styles.folderIconBadge}>
                        <Ionicons name="folder" size={20} color="#007aff" />
                      </View>
                      <Text style={styles.folderName} numberOfLines={1}>
                        {folder.name}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.folderStatsRow}>
                    <Text style={styles.folderStatsText}>
                      {folder.completedCount} of {folder.totalCount} completed
                    </Text>
                    <Text style={styles.folderPercentageText}>
                      {folder.percentage}%
                    </Text>
                  </View>

                  <View style={styles.progressBarTrack}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { width: `${folder.percentage}%` },
                      ]}
                    />
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* Create / Rename Folder Modal */}
      <FolderFormModal
        visible={folderModal !== null}
        mode={folderModal?.mode || 'create'}
        initialName={
          folderModal?.mode === 'rename' ? folderModal.folder.name : ''
        }
        loading={folderModalLoading}
        onSubmit={handleFolderFormSubmit}
        onCancel={() => {
          if (!folderModalLoading) setFolderModal(null);
        }}
      />

      {/* Confirmation Dialog for Permanent Completion or Folder Deletion */}
      <ConfirmDialogModal
        visible={confirmState !== null}
        title={
          confirmState?.type === 'delete-folder'
            ? 'Delete Folder?'
            : 'Complete Checklist Item?'
        }
        message={
          confirmState?.type === 'delete-folder'
            ? `Are you sure you want to delete "${confirmState.folder.name}" and all ${confirmState.folder.totalCount} checklist item(s) inside it? This action cannot be undone.`
            : `Once "${confirmState?.item.text}" is marked as completed, it will be permanently locked and cannot be unchecked or reverted.`
        }
        confirmLabel={
          confirmState?.type === 'delete-folder' ? 'Delete' : 'Complete'
        }
        destructive={confirmState?.type === 'delete-folder'}
        iconName={
          confirmState?.type === 'delete-folder'
            ? 'trash-outline'
            : 'checkmark-circle-outline'
        }
        loading={confirmLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => {
          if (!confirmLoading) setConfirmState(null);
        }}
      />
    </View>
  );
};
