import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Modal, Pressable, Switch, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Line, Path, Circle, Text as SvgText } from 'react-native-svg';
import { addWeightForToday, getUserWeightHistory } from '../services/weightService';
import { isValidWeight } from '../services/weightDomain';
import { loadWeightGoal, saveWeightGoal } from '../services/weightGoalService';
import { collectAccountData, deleteBackedUpAccountData, downloadAccountWorkbook, type AccountBackup } from '../services/accountDataService';
import type { WeightHistoryItem } from '../types/weight';
import { Badge, Button, Card, colors as c, Header, Icon, Label, Page, Row, s, Section, type IconName } from '../fitness/ui';
import { useGymLogout, useGymProfile } from './GymLogoutContext';
import { useGymData, useGymResource } from './GymDataProvider';

type Preferences = { unit: 'kg' | 'lbs'; goalKg: number | null };
const defaults: Preferences = { unit: 'kg', goalKg: null };
const PreferencesContext = createContext<{ value: Preferences; ready: boolean; save: (p: Preferences) => Promise<void> }>({
  value: defaults, ready: false, save: async () => {},
});
export const useGymPreferencesReady = () => useContext(PreferencesContext).ready;
export function GymPreferencesProvider({ children }: { children: React.ReactNode }) {
  const profile = useGymProfile();
  const [value, setValue] = useState(defaults);
  const [loadedKey, setLoadedKey] = useState('');
  const key = 'gym-preferences:' + (profile?.userId || '');
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      let local: Partial<Preferences> = {};
      try {
        const raw = await AsyncStorage.getItem(key);
        if (raw) local = JSON.parse(raw) as Partial<Preferences>;
      } catch {
        // Local unit preferences are optional.
      }
      let goalKg: number | null = null;
      if (profile?.userId && mounted) {
        try {
          goalKg = await loadWeightGoal(profile.userId, local.goalKg);
        } catch (error) {
          console.warn('Unable to load weight goal:', error);
        }
      }
      if (mounted) {
        setValue({ unit: local.unit === 'lbs' ? 'lbs' : 'kg', goalKg });
        setLoadedKey(key);
      }
    };
    void load();
    return () => { mounted = false; };
  }, [key, profile?.userId]);
  const save = async (next: Preferences) => {
    if (!profile?.userId) throw new Error('Sign in to save your weight goal.');
    if (next.goalKg !== value.goalKg && next.goalKg !== null) {
      await saveWeightGoal(profile.userId, next.goalKg);
    }
    if (next.unit !== value.unit) {
      const raw = await AsyncStorage.getItem(key);
      let previous: Partial<Preferences> = {};
      try { if (raw) previous = JSON.parse(raw) as Partial<Preferences>; } catch { /* Ignore invalid local preferences. */ }
      await AsyncStorage.setItem(key, JSON.stringify({ ...previous, unit: next.unit }));
    }
    setValue(next);
  };
  return <PreferencesContext.Provider value={{ value, save, ready: loadedKey === key }}>{children}</PreferencesContext.Provider>;
}
const displayWeight = (kg: number, unit: Preferences['unit']) => (unit === 'lbs' ? kg * 2.20462262 : kg).toFixed(1);
const toKg = (n: number, unit: Preferences['unit']) => unit === 'lbs' ? n / 2.20462262 : n;
const parse = (text: string) => /^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN;
export const friendlyDate = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function WeightChart({ records, goal, unit }: { records: WeightHistoryItem[]; goal: number | null; unit: Preferences['unit'] }) {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 42);
  const start = cutoff.getFullYear() + '-' + String(cutoff.getMonth() + 1).padStart(2, '0') + '-' + String(cutoff.getDate()).padStart(2, '0');
  const points = records.filter(r => r.date >= start).slice().reverse();
  const values = points.map(r => Number(displayWeight(r.weight, unit)));
  const goalValue = goal === null ? null : Number(displayWeight(goal, unit));
  const extent = goalValue === null ? values : [...values, goalValue];
  const low = extent.length ? Math.min(...extent) - 1 : 0;
  const high = extent.length ? Math.max(...extent) + 1 : 1;
  const y = (v: number) => 92 - (v - low) / (high - low) * 76;
  const xs = values.map((_, i) => values.length === 1 ? 150 : 32 + i * 258 / (values.length - 1));
  const line = values.map((v, i) => (i ? 'L' : 'M') + xs[i] + ',' + y(v)).join(' ');
  return <View style={s.chart}>
    <Row style={{ justifyContent: 'space-between' }}><Label style={s.small}>Last 6 weeks</Label>
      {points.length > 0 && <Badge>{displayWeight(points[points.length - 1].weight, unit)} {unit}</Badge>}</Row>
    <Svg width="100%" height={112} viewBox="0 0 300 112">
      {[16, 54, 92].map((n, i) => <React.Fragment key={n}>
        <Line x1={32} x2={290} y1={n} y2={n} stroke={c.border} />
        {!!extent.length && <SvgText x={0} y={n + 3} fontSize={9} fill={c.muted}>{(high - i * (high - low) / 2).toFixed(1)}</SvgText>}
      </React.Fragment>)}
      {goalValue !== null && <Line x1={32} x2={290} y1={y(goalValue)} y2={y(goalValue)} stroke={c.blue} strokeDasharray="3 4" />}
      {values.length > 1 && <Path d={line} stroke={c.blue} strokeWidth={2.5} fill="none" />}
      {values.map((v, i) => <Circle key={i} cx={xs[i]} cy={y(v)} r={3} fill={c.blue} />)}
    </Svg>
    {!points.length && <Label style={s.small}>Log your weight to see your trend.</Label>}
  </View>;
}
export function BodyWeightPanel({ settings }: { settings: () => void }) {
  const profile = useGymProfile();
  const { cache } = useGymData();
  const { value } = useContext(PreferencesContext);
  const uid = profile?.userId;
  const load = useCallback(() => uid ? getUserWeightHistory(uid) : Promise.reject(new Error('Sign in to view weight.')), [uid]);
  const resource = useGymResource('weight', ['weight'], load);
  const records = resource.data || [];
  const [error, setError] = useState('');
  const [logging, setLogging] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const log = async () => {
    if (!profile || busy) return;
    const kg = toKg(parse(input), value.unit);
    if (!isValidWeight(kg)) { setError('Enter a weight greater than 0 and below 500 kg.'); return; }
    setBusy(true); setError('');
    try { await addWeightForToday(profile.userId, kg); setInput(''); setLogging(false); cache.invalidate(['weight']); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to log weight.'); }
    finally { setBusy(false); }
  };
  const latest = records[0];
  return <Card>
    <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <Label style={s.section}>Body weight</Label>
      <Row><Button secondary icon="flag-outline" onPress={settings}>{value.goalKg === null ? 'Set goal' : displayWeight(value.goalKg, value.unit) + ' ' + value.unit}</Button>
        <Button icon="add" onPress={() => { setLogging(v => !v); setError(''); }}>Log</Button></Row>
    </Row>
    {logging && <Row><TextInput value={input} onChangeText={setInput} keyboardType="decimal-pad"
      placeholder={'Weight (' + value.unit + ')'} style={{ flex: 1, padding: 12, borderWidth: 1, borderColor: c.border, borderRadius: 12, color: c.ink }} />
      <Button onPress={() => void log()}>{busy ? 'Saving…' : 'Save'}</Button></Row>}
    {!!error && <Label style={{ color: c.danger }}>{error}</Label>}
    {!!resource.error && <><Label style={{ color: c.danger }}>{resource.error}</Label>
      <Button secondary onPress={resource.refresh}>Retry</Button></>}
    {latest ? <><Row style={{ justifyContent: 'space-between' }}>
      <Row><Label style={{ color: c.ink, fontSize: 28, fontWeight: '800' }}>{displayWeight(latest.weight, value.unit)}</Label>
        <Label style={s.muted}>{value.unit}</Label>
        {latest.change !== null && <Badge green>{latest.change > 0 ? '+' : ''}{displayWeight(latest.change, value.unit)} {value.unit}</Badge>}</Row>
      <Label style={s.small}>{friendlyDate(new Date(latest.date + 'T12:00:00'))}</Label></Row>
      {value.goalKg !== null && <Label style={s.muted}>Target {displayWeight(value.goalKg, value.unit)} {value.unit} · {displayWeight(Math.abs(value.goalKg - latest.weight), value.unit)} {value.goalKg >= latest.weight ? 'to gain' : 'to lose'}</Label>}
    </> : <Label style={s.muted}>{resource.loading ? 'Loading body weight…' : 'No weight logged yet. Log your first entry to see your trend.'}</Label>}
    <WeightChart records={records} goal={value.goalKg} unit={value.unit} />
  </Card>;
}

function SettingRow({ icon, title, detail, right, onPress }: {
  icon: IconName; title: string; detail: string; right?: React.ReactNode; onPress?: () => void;
}) {
  const content = <Row><View style={{ backgroundColor: c.pale, borderRadius: 12, padding: 10 }}>
    <Icon name={icon} color={c.blue} /></View>
    <View style={{ flex: 1 }}><Label style={s.strong}>{title}</Label><Label style={s.muted}>{detail}</Label></View>{right}</Row>;
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button">{content}</Pressable> : content;
}

function ClearDataControl({ uid }: { uid: string }) {
  const { cache } = useGymData();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<AccountBackup | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const close = () => {
    if (busy) return;
    setOpen(false); setBackup(null); setDone(false); setError('');
  };
  const exportData = async () => {
    setBusy(true); setError('');
    try {
      const collected = await collectAccountData(uid);
      await downloadAccountWorkbook(collected);
      setBackup(collected);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to export your data.');
    } finally { setBusy(false); }
  };
  const deleteData = async () => {
    if (!backup) return;
    setBusy(true); setError('');
    try {
      await deleteBackedUpAccountData(backup);
      cache.invalidateAll();
      setBackup(null); setDone(true);
    } catch (e) {
      setBackup(null);
      setError((e instanceof Error ? e.message : 'Deletion failed.') +
        ' Some records may already have been deleted. Export again before retrying.');
      cache.invalidateAll();
    } finally { setBusy(false); }
  };
  return <>
    <Card><SettingRow icon="trash-outline" title="Clear data" detail="Export and delete your app data"
      onPress={() => setOpen(true)} /></Card>
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'center', padding: 24 }}>
        <Card style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          <Label style={s.title}>{done ? 'Data cleared' : backup ? 'Confirm deletion' : 'Clear data?'}</Label>
          <Label style={s.muted}>{done ? 'Your app data was deleted. Your account profile was kept.' :
            backup ? 'Your Excel export is ready. Confirm you saved it before permanently deleting your notes, weight history and workout data. Your account profile will stay.' :
              'This will permanently delete your notes, weight history and workout data. First, we will export your data as an Excel file for future reference. Your account profile will stay.'}</Label>
          {!!error && <Label style={{ color: c.danger }}>{error}</Label>}
          {done ? <Button onPress={close}>Done</Button> : <>
            {backup
              ? <Button disabled={busy} onPress={() => void deleteData()}>{busy ? 'Deleting…' : 'I saved the Excel file — delete data'}</Button>
              : <Button disabled={busy} onPress={() => void exportData()}>{busy ? 'Preparing export…' : 'Export Excel file'}</Button>}
            <Button secondary disabled={busy} onPress={close}>Cancel</Button>
          </>}
        </Card>
      </View>
    </Modal>
  </>;
}

export function GymSettings({ back }: { back: () => void }) {
  const profile = useGymProfile();
  const logout = useGymLogout();
  const { value, save } = useContext(PreferencesContext);
  const [goal, setGoal] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const update = async (p: Preferences) => {
    try { await save(p); setEditing(false); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to save preferences.'); }
  };
  return <Page header={<Header title="Settings" back={back} />}>
    <Card><SettingRow icon="person-outline" title={profile?.name || 'Profile'}
      detail={profile?.createdAt ? 'Training since ' + new Date(profile.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : 'Gym profile'} /></Card>
    <Section>Training & units</Section>
    <Card><SettingRow icon="scale-outline" title="Weight unit" detail="Used for body weight and lifts"
      right={<Row>
        <Label style={[s.small, { color: value.unit === 'kg' ? c.blue : c.muted }]}>kg</Label>
        <Switch accessibilityLabel="Use pounds for weight" value={value.unit === 'lbs'}
          trackColor={{ false: c.border, true: c.blue }} thumbColor="#fff"
          onValueChange={pounds => void update({ ...value, unit: pounds ? 'lbs' : 'kg' })} />
        <Label style={[s.small, { color: value.unit === 'lbs' ? c.blue : c.muted }]}>lbs</Label>
      </Row>} /></Card>
    <Card><SettingRow icon="flag-outline" title="Target body weight"
      detail={value.goalKg === null ? 'Set your goal' : displayWeight(value.goalKg, value.unit) + ' ' + value.unit}
      onPress={() => { setGoal(value.goalKg === null ? '' : displayWeight(value.goalKg, value.unit)); setEditing(v => !v); }} />
      {editing && <Row><TextInput value={goal} onChangeText={setGoal} keyboardType="decimal-pad" placeholder={'Goal (' + value.unit + ')'}
        style={{ flex: 1, padding: 10, borderWidth: 1, borderColor: c.border, borderRadius: 10, color: c.ink }} />
        <Button onPress={() => {
          const kg = toKg(parse(goal), value.unit);
          if (!isValidWeight(kg)) { setError('Enter a goal greater than 0 and below 500 kg.'); return; }
          void update({ ...value, goalKg: kg });
        }}>Save</Button></Row>}
    </Card>
    <Section>Account</Section>
    {profile?.userId && <ClearDataControl uid={profile.userId} />}
    {logout && <Card><SettingRow icon="log-out-outline" title="Sign out" detail="Sign out of this device" onPress={() => void logout()} /></Card>}
    {!!error && <Label style={{ color: c.danger }}>{error}</Label>}
  </Page>;
}
