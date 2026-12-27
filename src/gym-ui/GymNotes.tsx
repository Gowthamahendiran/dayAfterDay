import React, { useCallback, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { auth } from '../config/firebase';
import {
  createNoteFolder, createChecklistItem, completeChecklistItem, renameNoteFolder, deleteNoteFolder,
} from '../services/noteService';
import { loadNotes, useGymData, useGymResource } from './GymDataProvider';
import { useGymProfile } from './GymLogoutContext';
import { Button, Card, colors as c, Header, Icon, Label, Page, Row, s, Section } from '../fitness/ui';

type Props = { id?: string; go: (view: string, id?: string) => void; back: () => void };

function createdLabel(value: unknown): string {
  const date = value instanceof Date ? value :
    value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function'
      ? value.toDate() as Date : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : '';
}

export function GymNotes({ id, go, back }: Props) {
  const { cache } = useGymData();
  const uid = useGymProfile()?.userId;
  const load = useCallback(() => uid ? loadNotes(uid) : Promise.reject(new Error('Please sign in to view notes.')), [uid]);
  const resource = useGymResource('notes', ['notes'], load);
  const folders = resource.data?.folders || [];
  const items = resource.data?.items || [];
  const loading = resource.loading;
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [folderAction, setFolderAction] = useState<'rename' | 'delete' | null>(null);
  const folder = folders.find(f => f.id === id);
  const folderItems = items.filter(i => i.folderId === id);
  const save = async () => {
    if (busy) return;
    const uid = auth.currentUser?.uid;
    if (!uid || !text.trim()) { setError('Please enter a name or checklist item.'); return; }
    setBusy(true); setError('');
    try {
      if (id) await createChecklistItem(uid, id, text);
      else await createNoteFolder(uid, text);
      setText(''); setEditing(false); cache.invalidate(['notes']);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save.'); }
    finally { setBusy(false); }
  };
  const complete = async (itemId: string) => {
    const uid = auth.currentUser?.uid;
    if (!uid || busy) return;
    setBusy(true); setError('');
    try { await completeChecklistItem(uid, itemId); cache.invalidate(['notes']); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update item.'); }
    finally { setBusy(false); }
  };
  const changeFolder = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid || !id || busy) return;
    setBusy(true); setError('');
    try {
      if (folderAction === 'delete') { await deleteNoteFolder(uid, id); cache.invalidate(['notes']); back(); }
      else { await renameNoteFolder(uid, id, text); setText(''); setFolderAction(null); cache.invalidate(['notes']); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update folder.'); }
    finally { setBusy(false); }
  };
  const header = id ? <Header title={folder?.name || 'Workout notes'} back={back}
    right={<Row><Button secondary icon="pencil-outline" onPress={() => { setText(folder?.name || ''); setFolderAction('rename'); }}>Edit</Button>
      <Button secondary icon="trash-outline" onPress={() => setFolderAction('delete')}>Delete</Button></Row>} />
    : <View style={s.homeHeader}><View style={{ flex: 1 }}><Label style={s.title}>Notes</Label></View>
      <Button icon="add" onPress={() => setEditing(v => !v)}>Create Folder</Button></View>;
  return <Page header={header}>
    {folderAction && <Card>
      <Label style={s.strong}>{folderAction === 'delete' ? 'Delete this folder and its items?' : 'Rename folder'}</Label>
      {folderAction === 'rename' && <TextInput value={text} onChangeText={setText} maxLength={60}
        style={{ padding: 12, borderWidth: 1, borderColor: c.border, borderRadius: 12, color: c.ink }} />}
      <Row><Button secondary onPress={() => { setFolderAction(null); setText(''); }}>Cancel</Button>
        <Button onPress={() => void changeFolder()}>{folderAction === 'delete' ? 'Confirm delete' : 'Save name'}</Button></Row>
    </Card>}
    {(editing || (!!id && !folderAction)) && <Row>
      <TextInput value={text} onChangeText={setText} maxLength={id ? 200 : 60}
        placeholder={id ? 'Add a checklist item…' : 'Folder name'} placeholderTextColor={c.muted}
        style={{ flex: 1, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, color: c.ink }} />
      <Button onPress={() => void save()}>{busy ? 'Saving…' : id ? 'Add item' : 'Create folder'}</Button>
    </Row>}
    {!!error && <Label style={{ color: c.danger }}>{error}</Label>}
    {!!resource.error && <Card><Label style={{ color: c.danger }}>{resource.error}</Label>
      <Button secondary onPress={resource.refresh}>Retry</Button></Card>}
    {loading && <Label style={s.muted}>Loading notes…</Label>}
    {!loading && !id && !folders.length && <Card>
      <Icon name="folder-outline" size={30} color={c.blue} />
      <Label style={s.strong}>No notes yet</Label>
      <Label style={s.muted}>Create a folder to keep workout notes and checklists.</Label>
    </Card>}
    {!id && folders.map(f => {
      const list = items.filter(i => i.folderId === f.id);
      const done = list.filter(i => i.completed).length;
      const percent = list.length ? Math.round(done / list.length * 100) : 0;
      return <Pressable key={f.id} accessibilityRole="button" onPress={() => go('note-folder', f.id)}>
        <Card><Row><View style={{ backgroundColor: c.pale, borderRadius: 14, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="folder" color={c.blue} size={25} /></View><Label style={s.strong}>{f.name}</Label></Row>
          <Row style={{ justifyContent: 'space-between' }}><Label style={s.muted}>{done} of {list.length} completed</Label>
            <Label style={{ color: c.blue, fontWeight: '700' }}>{percent}%</Label></Row>
          <View style={{ height: 6, borderRadius: 4, backgroundColor: c.pale }}>
            <View style={{ height: 6, borderRadius: 4, backgroundColor: c.blue, width: (percent + '%') as `${number}%` }} />
          </View>
        </Card>
      </Pressable>;
    })}
    {!!id && <>
      {!loading && !folderItems.length && <Label style={s.muted}>Add your first checklist item above.</Label>}
      {[false, true].map(done => {
        const group = folderItems.filter(i => i.completed === done);
        return <React.Fragment key={String(done)}>
        <Section>{done ? 'Completed' : 'Pending'} ({group.length})</Section>
        {group.map(item => <Card key={item.id}><Row>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: item.completed, disabled: item.completed }}
          disabled={item.completed || busy} onPress={() => void complete(item.id)}>
          <Icon name={item.completed ? 'checkbox' : 'square-outline'} color={c.blue} size={25} />
        </Pressable>
        <View style={{ flex: 1 }}><Label style={s.strong}>{item.text}</Label>
          {!!createdLabel(item.createdAt) && <Label style={s.small}>Created · {createdLabel(item.createdAt)}</Label>}</View>
        </Row></Card>)}
        </React.Fragment>;
      })}
    </>}
  </Page>;
}
