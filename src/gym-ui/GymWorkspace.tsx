import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { useFocusEffect } from 'expo-router';
import { Timestamp } from 'firebase/firestore';
import { gymService, type DocumentRecord, type WorkoutPlan, type WorkoutSchedule,
  type Weekday, type ExerciseTarget, type SetDocument,
  validateExerciseInput, validateSetInput, localWorkoutDate, mondayOfWeek, completedStatistics } from '../gym';
import { Badge, Button, Card, colors as c, Divider, Footer, Header, Icon, IconButton, Label, Page, Row, s, Section } from '../fitness/ui';
import { ExerciseGallery } from '../fitness/ExerciseGallery';
import { flowCategories } from '../fitness/flow';
import { SearchSelect } from '../fitness/SearchSelect';
import { useGymProfile } from './GymLogoutContext';
import { useGymData, useGymResource as useResource, completedKey, loadHistory, loadPlansSchedules, loadQueue } from './GymDataProvider';
import { BodyWeightPanel, GymSettings, friendlyDate } from './GymHomePanels';
import { GymTabBar, StatGrid, HomeStatGrid, WeeklyChart, workoutStreak, type GymTab } from './GymDashboardVisuals';
import { GymNotes } from './GymNotes';
import { GymEmptyState } from './GymEmptyState';
import { ExercisePreview, NamedExercisePreview, usePreviewMotion } from '../fitness/ExercisePreview';
import { findPreview } from '../fitness/previewLookup';
import { movePlanExercise } from '../gym/planSelection';

type Go = (view: string, id?: string) => void;
const days: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const today = () => localWorkoutDate(new Date(), zone);
const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';

function State({ loading, error, refresh }: { loading: boolean; error: string; refresh: () => void }) {
  if (loading) return <Label style={s.muted}>Loading…</Label>;
  if (error) return <Card><Label style={{ color: c.danger }}>{error}</Label><Button secondary onPress={refresh}>Retry</Button></Card>;
  return null;
}
function Input({ label, value, change, numeric = false }: {
  label: string; value: string; change: (v: string) => void; numeric?: boolean;
}) {
  return <View style={{ gap: 5, flex: 1 }}><Label style={s.small}>{label}</Label>
    <TextInput value={value} onChangeText={change} keyboardType={numeric ? 'decimal-pad' : 'default'}
      style={{ borderWidth: 1, borderColor: c.border, borderRadius: 10, backgroundColor: '#fff', color: c.ink, padding: 10, minHeight: 44 }} />
  </View>;
}
function numberInput(value: string): number {
  return /^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
}
function useAction() {
  const { cache } = useGymData();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    if (busy) return false;
    setBusy(true); setError('');
    try { await cache.batch(action); return true; }
    catch (e) { setError(message(e)); return false; }
    finally { setBusy(false); }
  };
  return { busy, error, run };
}
function ActionError({ error }: { error: string }) {
  return error ? <Label style={{ color: c.danger }}>{error}</Label> : null;
}
function Dashboard({ go, queueOnly = false }: { go: Go; back: () => void; queueOnly?: boolean }) {
  const { cache, service: mutations } = useGymData();
  const profile = useGymProfile();
  const date = today();
  const load = useCallback(async () => {
    if (!queueOnly) {
      const list = await cache.fetch('plans:schedules', ['plans', 'schedules'], loadPlansSchedules);
      return { ...list, history: [] as DocumentRecord<import('../gym').WorkoutSession>[] };
    }
    return loadQueue(cache, date);
  }, [cache, date, queueOnly]);
  const r = useResource(queueOnly ? 'queue:' + date : 'home:plans', ['plans', 'schedules', 'sessions'], load);
  const loadStats = useCallback(() => queueOnly ? Promise.resolve([]) : gymService.completedForStatistics('0001-01-01', date), [date, queueOnly]);
  const statsResource = useResource(queueOnly ? 'queue:empty-stats' : completedKey(date), ['statistics'], loadStats);
  const completed = statsResource.data || [];
  const stats = completedStatistics(completed);
  const action = useAction();
  const start = (schedule: DocumentRecord<WorkoutSchedule>, plan: DocumentRecord<WorkoutPlan>) => action.run(async () => {
    const now = Timestamp.now();
    const id = await mutations.startScheduledSession(schedule.id, date, {
      planId: plan.id, scheduleId: schedule.id, planNameSnapshot: plan.name, categorySnapshot: plan.category,
      workoutDate: date, timezone: schedule.timezone, status: 'in_progress', startedAt: now,
      completedAt: null, exercises: plan.exercises.map(e => ({ ...e, completedSets: [] })),
    });
    const entries = await gymService.getSessionExercises(id);
    for (const entry of entries) {
      for (let n = 1; n <= entry.targetSets; n++) {
        await mutations.createExerciseSet(id, entry.id, {
          setNumber: n, reps: entry.targetReps, weightKg: entry.targetWeightKg, completed: false, completedAt: null,
        });
      }
    }
    go('queue');
  });
  const active = r.data?.schedules.filter(x => x.isActive && x.startDate <= date && (!x.endDate || x.endDate >= date)) || [];
  const noHistory = !!statsResource.data && !statsResource.loading && !statsResource.error && stats.sessionCount === 0;
  const noPlans = !!r.data && !r.loading && !r.error && r.data.plans.length === 0;
  const noScheduledWorkout = queueOnly && !!r.data && !r.loading && !r.error && active.length === 0;
  const yearCompleted = completed.filter(x => x.workoutDate.startsWith(date.slice(0, 4)));
  const header = queueOnly
    ? <View style={s.homeHeader}><View style={{ flex: 1 }}><Label style={s.title}>Workout Queue</Label></View>
        {!noScheduledWorkout && <Button secondary icon="add" onPress={() => go('new-plan')}>Workout</Button>}
      </View>
    : <View style={s.homeHeader}><View style={{ flex: 1 }}>
        <Label style={s.title}>Hi, {profile?.name || 'there'} 👋</Label>
        <Label style={s.muted}>{new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</Label>
      </View><IconButton name="settings-outline" onPress={() => go('settings')} /></View>;
  return <Page header={header} contentStyle={noScheduledWorkout ? { flexGrow: 1, justifyContent: 'center' } : undefined}>
    {!queueOnly && <>
      {noPlans && noHistory &&
        <GymEmptyState title="No workout plans yet" description="Add a workout plan to get started."
          onAdd={() => go('schedules')} />}
      <State {...r} />
      {!(noPlans && noHistory) && <>
      <HomeStatGrid total={statsResource.data ? stats.sessionCount : null}
        year={statsResource.data ? yearCompleted.length : null}
        volume={statsResource.data ? stats.volumeKg : null}
        dates={statsResource.data ? stats.dates : null} today={date} />
      <WeeklyChart dates={statsResource.data ? yearCompleted.map(x => x.workoutDate) : null} through={date} />
      </>}
      <BodyWeightPanel settings={() => go('settings')} />
      {statsResource.error && <State {...statsResource} />}
    </>}
    {queueOnly && <>
    <State {...r} loading={r.refreshing} />
    {!r.refreshing && !r.error && <>
      {noScheduledWorkout
        ? <GymEmptyState title="No workout scheduled today"
            description="Add a workout to your weekly plan to get started."
            onAdd={() => go('schedules')} />
        : <Section>Scheduled today</Section>}
      {active.map(schedule => {
        const plan = r.data?.plans.find(p => p.id === schedule.planId);
        if (!plan) return null;
        const session = r.data?.history.find(h =>
          (h.scheduleId === schedule.id || (h.scheduleId === null && h.planId === schedule.planId)) &&
          h.workoutDate === date &&
          h.status !== 'cancelled'
        );
        const recorded = session?.exercises.flatMap(e => e.completedSets).filter(set => set.completed).length ?? 0;
        const targets = (session?.exercises || plan.exercises).reduce((sum, e) => sum + e.targetSets, 0);
        if (session?.status === 'in_progress') return <View key={schedule.id} style={{ gap: 10 }}>
          {session.exercises.map(ex => {
            const done = ex.completedSets.filter(set => set.completed).length >= ex.targetSets;
            return <Pressable key={ex.entryId} accessibilityRole="button"
              onPress={() => go('log-exercise', session.id + '~' + ex.entryId)}>
              <Card><Row><Icon name={done ? 'checkbox' : 'square-outline'} color={c.blue} />
                <View style={{ flex: 1 }}><Label style={s.strong}>{ex.nameSnapshot}</Label>
                  <Label style={s.small}>{ex.loadType === 'weighted' ? 'Weighted' : 'Bodyweight'}</Label></View>
                <View style={{ width: 68 }}><NamedExercisePreview name={ex.nameSnapshot} height={56} /></View>
                <Icon name="chevron-forward" color={c.muted} size={17} />
              </Row></Card>
            </Pressable>;
          })}
          <Button icon="checkmark-circle-outline" onPress={() => void action.run(async () => {
            await mutations.completeSession(session.id);
          })}>Finish Workout</Button>
        </View>;
        return <Card key={schedule.id}><Row><Icon name="square-outline" color={c.muted} /><View style={{ flex: 1 }}><Label style={s.strong}>{plan.name}</Label>
          <Label style={s.small}>{session?.status === 'completed' ? 'Completed' : session ? 'In progress' : 'Scheduled'}</Label></View></Row>
          {(session?.exercises || plan.exercises).map(e => <Label key={e.entryId} style={s.muted}>{e.nameSnapshot} · {e.targetSets} × {e.targetReps}</Label>)}
          {session && <Label style={s.small}>{recorded} / {targets} sets completed</Label>}
          <Button onPress={() => { if (session) go('session', session.id); else void start(schedule, plan); }}>
            {session ? 'View session' : 'Start workout'}</Button>
        </Card>;
      })}
      {!queueOnly && <>
      <Section>Workout plans</Section>
      {!r.data?.plans.length && <Label style={s.muted}>No workout plans yet. Please create your first plan.</Label>}
      {r.data?.plans.map(p => <Card key={p.id}><Label style={s.strong}>{p.name}</Label><Label style={s.muted}>{p.category} · {p.exercises.length} exercises</Label></Card>)}
      </>}
    </>}
    <ActionError error={action.error} />
    </>}
  </Page>;
}

function SessionSetRow({ sessionId, entryId, set, editable, refresh }: {
  sessionId: string; entryId: string; set: DocumentRecord<SetDocument>; editable: boolean; refresh: () => void;
}) {
  const { service: mutations } = useGymData();
  const [reps, setReps] = useState(String(set.reps));
  const [weight, setWeight] = useState(String(set.weightKg));
  const action = useAction();
  const save = (completed: boolean) => action.run(async () => {
    const values = { setNumber: set.setNumber, reps: numberInput(reps), weightKg: numberInput(weight),
      completed, completedAt: completed ? Timestamp.now() : null };
    const errors = validateSetInput(values);
    if (errors.length) throw new Error(errors.join(' '));
    await mutations.updateSetReps(sessionId, entryId, set.id, values.reps);
    await mutations.updateSetWeight(sessionId, entryId, set.id, values.weightKg);
    if (completed !== set.completed) await mutations.updateSetCompletion(sessionId, entryId, set.id, completed);
    refresh();
  });
  if (!editable) return <><Divider /><Row style={{ justifyContent: 'space-between' }}>
    <Label style={s.small}>Set {set.setNumber}</Label>
    <Label style={s.strong}>{set.weightKg === null ? 'Bodyweight' : set.weightKg + ' kg'} × {set.reps}</Label>
  </Row></>;
  return <View style={{ gap: 8 }}><Divider /><Label style={s.small}>Set {set.setNumber} · {set.completed ? 'Completed' : 'Pending'}</Label>
    {editable ? <><Row><Input label="Reps" value={reps} change={setReps} numeric />
      <Input label="Weight (kg)" value={weight} change={setWeight} numeric /></Row>
      <Row><Button secondary onPress={() => void save(set.completed)}>Save values</Button>
        <Button onPress={() => void save(!set.completed)}>{set.completed ? 'Uncheck' : 'Complete set'}</Button></Row></>
      : <Label>{set.reps} reps · {set.weightKg} kg</Label>}
    <ActionError error={action.error} />
  </View>;
}
function SessionView({ id, go, back, readOnly = false }: { id: string; go: Go; back: () => void; readOnly?: boolean }) {
  const { service: mutations } = useGymData();
  const load = useCallback(async () => {
    const session = await gymService.getSession(id);
    if (!session) throw new Error('Workout session not found.');
    const exercises = await gymService.getSessionExercises(id);
    const rows = await Promise.all(exercises.map(async e => ({ ...e, sets: await gymService.getExerciseSets(id, e.id) })));
    return { session, rows };
  }, [id]);
  const r = useResource('session:' + id, [`session:${id}`], load);
  const action = useAction();
  const editable = !readOnly && r.data?.session.status === 'in_progress';
  if (readOnly && r.data && r.data.session.status !== 'completed') {
    return <Page header={<Header title="Workout history" back={back} />}>
      <Label style={s.muted}>This workout is not completed.</Label>
    </Page>;
  }
  return <Page header={<Header title={r.data?.session.planNameSnapshot || 'Workout session'} back={back}
    subtitle={r.data ? friendlyDate(r.data.session.startedAt.toDate()) + ' · ' + r.data.session.startedAt.toDate().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }) : undefined} />}>
    <State {...r} />
    {!r.loading && !r.error && r.data && <>
      <Row>{[
        ...(!readOnly ? [['Duration', r.data.session.completedAt ? Math.max(0, Math.round((r.data.session.completedAt.toMillis() - r.data.session.startedAt.toMillis()) / 60000)) + ' min' : '—']] : []),
        ['Volume', Math.round(r.data.rows.reduce((sum, ex) => sum + ex.sets.filter(set => set.completed)
          .reduce((n, set) => n + (set.weightKg || 0) * set.reps, 0), 0)).toLocaleString() + ' kg'],
        ['Sets', r.data.rows.reduce((sum, ex) => sum + ex.sets.filter(set => set.completed).length, 0) + ' sets'],
      ].map(([label, value]) => <Card key={label} style={{ flex: 1, padding: 10 }}>
        <Label style={s.section}>{label}</Label><Label style={s.strong}>{value}</Label>
      </Card>)}</Row>
      {r.data.rows.map(e => <Card key={e.id}><Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><Label style={s.strong}>{e.nameSnapshot}</Label>
          <Label style={s.small}>{e.loadType === 'weighted' ? 'Weighted' : 'Bodyweight'} · {e.sets.length} sets logged</Label></View>
        {!readOnly && <Button secondary icon="trending-up-outline" onPress={() => go('exercise-progress', e.exerciseId)}>Progress</Button>}
      </Row>
        <NamedExercisePreview name={e.nameSnapshot} height={110} />
        {editable && <Button secondary onPress={() => go('log-exercise', id + '~' + e.id)}>Log sets</Button>}
        {e.sets.map(set => <SessionSetRow key={set.id + ':' + set.reps + ':' + set.weightKg + ':' + set.completed}
          sessionId={id} entryId={e.id} set={set} editable={false} refresh={r.refresh} />)}
        {!e.sets.length && <Label style={s.muted}>No sets recorded.</Label>}
        {editable && e.sets.length < e.targetSets && <Button secondary onPress={() => void action.run(async () => {
          const existing = new Set(e.sets.map(set => set.setNumber));
          for (let n = 1; n <= e.targetSets; n++) {
            if (!existing.has(n)) await mutations.createExerciseSet(id, e.id, {
              setNumber: n, reps: e.targetReps, weightKg: e.targetWeightKg, completed: false, completedAt: null,
            });
          }

        })}>Add missing sets</Button>}
      </Card>)}
      {editable && <Button onPress={() => void action.run(async () => { await mutations.completeSession(id); go('history'); })}>Complete workout</Button>}
      <ActionError error={action.error} />
    </>}
  </Page>;
}

type DraftSet = { id?: string; setNumber: number; reps: string; weight: string; completed: boolean; wasCompleted: boolean };
function ExerciseLog({ id, go, back }: { id: string; go: Go; back: () => void }) {
  const [sessionId, entryId] = id.split('~');
  const load = useCallback(async () => {
    if (!sessionId || !entryId) throw new Error('Invalid exercise reference.');
    const [session, exercises, sets] = await Promise.all([
      gymService.getSession(sessionId), gymService.getSessionExercises(sessionId),
      gymService.getExerciseSets(sessionId, entryId)
    ]);
    const exercise = exercises.find(e => e.id === entryId);
    if (!session || session.status !== 'in_progress' || !exercise) throw new Error('Exercise is not available for logging.');
    return { exercise, sets };
  }, [sessionId, entryId]);
  const r = useResource('log:' + id, [`session:${sessionId}`], load);
  if (!r.data) return <Page header={<Header title="Log exercise" back={back} />}><State {...r} /></Page>;
  return <ExerciseLogForm key={id} sessionId={sessionId} entryId={entryId} data={r.data} go={go} back={back} />;
}
function ExerciseLogForm({ sessionId, entryId, data, go, back }: {
  sessionId: string; entryId: string;
  data: { exercise: { nameSnapshot: string; loadType: string; targetSets: number; targetReps: number; targetWeightKg: number };
    sets: DocumentRecord<SetDocument>[] };
  go: Go; back: () => void;
}) {
  const { service: mutations } = useGymData();
  const weighted = data.exercise.loadType === 'weighted';
  const [rows, setRows] = useState<DraftSet[]>(() => {
    if (data.sets.length) return [...data.sets].sort((a, b) => a.setNumber - b.setNumber).map(set => ({
      id: set.id, setNumber: set.setNumber, reps: String(set.reps), weight: String(set.weightKg),
      completed: set.completed, wasCompleted: set.completed,
    }));
    return Array.from({ length: data.exercise.targetSets }, (_, i) => ({
      setNumber: i + 1, reps: String(data.exercise.targetReps), weight: String(data.exercise.targetWeightKg ?? 0),
      completed: false, wasCompleted: false,
    }));
  });
  const action = useAction();
  const change = (number: number, patch: Partial<DraftSet>) =>
    setRows(previous => previous.map(row => row.setNumber === number ? { ...row, ...patch } : row));
  const valid = rows.every(row => {
    const reps = numberInput(row.reps);
    const weight = weighted ? numberInput(row.weight) : 0;
    return validateExerciseInput({ targetSets: 1, targetReps: reps, targetWeightKg: weight }).length === 0;
  });
  const canSave = !action.busy && valid && rows.some(row => row.completed);
  const addSet = () => {
    setRows(previous => {
      const number = Array.from({ length: 30 }, (_, i) => i + 1).find(n => !previous.some(row => row.setNumber === n));
      if (!number) return previous;
      const original = data.sets.find(set => set.setNumber === number);
      const last = previous[previous.length - 1];
      return [...previous, {
        id: original?.id, setNumber: number, reps: last?.reps ?? String(data.exercise.targetReps),
        weight: last?.weight ?? String(data.exercise.targetWeightKg ?? 0),
        completed: false, wasCompleted: original?.completed ?? false,
      }].sort((a, b) => a.setNumber - b.setNumber);
    });
  };
  const save = () => {
    if (!canSave) return;
    return action.run(async () => {
      for (const row of rows) {
        const reps = numberInput(row.reps);
        const weightKg = weighted ? numberInput(row.weight) : 0;
        const original = data.sets.find(set => set.id === row.id);
        if (original) {
          if (original.reps !== reps) await mutations.updateSetReps(sessionId, entryId, original.id, reps);
          if (original.weightKg !== weightKg) await mutations.updateSetWeight(sessionId, entryId, original.id, weightKg);
          if (original.completed !== row.completed) {
            await mutations.updateSetCompletion(sessionId, entryId, original.id, row.completed);
          }
        } else {
          await mutations.createExerciseSet(sessionId, entryId, {
            setNumber: row.setNumber, reps, weightKg, completed: row.completed,
            completedAt: row.completed ? Timestamp.now() : null,
          });
        }
      }
      for (const original of data.sets) {
        if (!original.completed && !rows.some(row => row.id === original.id)) {
          await mutations.deleteExerciseSet(sessionId, entryId, original.id);
        }
      }
      go('queue');
    });
  };
  const checked = rows.filter(row => row.completed).length;
  return <Page header={<Header title={data.exercise.nameSnapshot} back={back}
    subtitle={weighted ? 'Weighted Exercise' : 'Bodyweight Exercise'} />}
    footer={<Footer><Button icon="checkmark-circle-outline" disabled={!canSave} onPress={() => void save()}>
      {action.busy ? 'Saving…' : 'Save & Back to Queue'}</Button></Footer>}>
    <Card>
      <Label style={s.strong}>Today’s sets</Label>
      <Label style={s.muted}>Planned: {data.exercise.targetSets} sets × {data.exercise.targetReps} reps</Label>
      <Label style={s.small}>Edit the values for today and check each set you complete. Your weekly plan stays the same.</Label>
    </Card>
    <Row style={{ justifyContent: 'space-between' }}>
      <Section>Sets</Section><Label style={s.small}>{checked} / {rows.length} completed</Label>
    </Row>
    {rows.map(row => <Card key={row.setNumber}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Label style={s.strong}>Set {row.setNumber}</Label>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={'Complete set ' + row.setNumber}
          accessibilityState={{ checked: row.completed }} onPress={() => change(row.setNumber, { completed: !row.completed })}
          style={[s.row, { paddingVertical: 8 }]}>
          <Icon name={row.completed ? 'checkbox' : 'square-outline'} color={row.completed ? c.blue : c.muted} />
          <Label style={s.small}>{row.completed ? 'Completed' : 'Mark complete'}</Label>
        </Pressable>
      </Row>
      <Row>
        <Input label="Reps" value={row.reps} change={reps => change(row.setNumber, { reps })} numeric />
        {weighted && <Input label="Weight (kg)" value={row.weight} change={weight => change(row.setNumber, { weight })} numeric />}
      </Row>
      {row.setNumber > data.exercise.targetSets && !row.wasCompleted && !row.completed && <Button secondary onPress={() =>
        setRows(previous => previous.filter(item => item.setNumber !== row.setNumber))}>Remove set</Button>}
    </Card>)}
    <Button secondary icon="add" disabled={rows.length >= 30 || action.busy} onPress={addSet}>Add set</Button>
    {!checked && <Label style={s.muted}>Check at least one completed set to save and return to the queue.</Label>}
    {!valid && <Label style={{ color: c.danger }}>Enter valid reps and weight for each set.</Label>}
    <ActionError error={action.error} />
  </Page>;
}
function HistoryView({ go }: { go: Go; back: () => void }) {
  const [filter, setFilter] = useState('All');
  const { cache } = useGymData();
  const date = today();
  const load = useCallback(() => loadHistory(cache, date), [cache, date]);
  const r = useResource('history:' + date, ['sessions', 'plans'], load);
  const [limit, setLimit] = useState(20);
  useFocusEffect(useCallback(() => {
    setLimit(20);
  }, []));
  const matching = (r.data?.completed || []).filter(session => session.status === 'completed' &&
    (filter === 'All' || session.categorySnapshot.toLowerCase() === filter.toLowerCase()))
    .sort((a, b) => b.workoutDate.localeCompare(a.workoutDate) || b.startedAt.toMillis() - a.startedAt.toMillis());
  const sessions = matching.slice(0, limit);
  const months = [...new Set(sessions.map(session => session.workoutDate.slice(0, 7)))];
  const empty = !!r.data && r.data.completed.length === 0 && !r.loading && !r.error;
  return <Page contentStyle={empty ? { flexGrow: 1, justifyContent: 'center' } : undefined} header={<View style={s.homeHeader}><View style={{ flex: 1 }}>
    <Label style={s.title}>Workout History</Label>
  </View><Button secondary icon="trending-up-outline" onPress={() => go('records')}>PRs</Button></View>}>
    {!empty && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {['All', 'Chest', 'Back', 'Shoulders', 'Legs'].map(value =>
        <Button key={value} secondary={filter !== value} onPress={() => { setFilter(value); setLimit(20); }}>{value}</Button>)}
    </ScrollView>}
    <State {...r} />
    {empty && <Card><Label style={s.strong}>No completed workouts yet</Label>
      <Label style={s.muted}>Finished workouts will appear here.</Label></Card>}
    {!empty && !r.loading && !r.error && <>
      {!sessions.length && <Card><Label style={s.strong}>No matching sessions</Label>
        <Label style={s.muted}>No completed workouts match this filter.</Label></Card>}
      {months.map(month => <React.Fragment key={month}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Section>{new Date(month + '-01T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</Section>
          <Label style={s.small}>{sessions.filter(x => x.workoutDate.startsWith(month)).length} sessions</Label>
        </Row>
      {sessions.filter(x => x.workoutDate.startsWith(month)).map(session => {
        const planName = session.planNameSnapshot ||
          r.data?.plans.find(p => p.id === session.planId)?.name ||
          'Workout session';
        return <Pressable key={session.id} onPress={() => go('history-session', session.id)}>
          <Card><Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}>
            <Label style={s.small}>{friendlyDate(new Date(session.workoutDate + 'T12:00:00'))} · {session.startedAt.toDate().toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true })}</Label>
            <Label style={s.strong}>{planName}</Label></View><Badge>{session.status.replace('_', ' ')}</Badge></Row>
            <Label style={s.muted}>{session.exercises.map(e => e.nameSnapshot).join(' · ')}</Label>
            <Divider /><Row style={{ justifyContent: 'space-between' }}>
              <Label style={s.strong}>{Math.round(completedStatistics([session]).volumeKg).toLocaleString()} kg</Label>
              <Row><Label style={{ color: c.blue, fontWeight: '700', fontSize: 14 }}>View session</Label><Icon name="chevron-forward" color={c.blue} size={16} /></Row>
            </Row>
          </Card>
        </Pressable>;
      })}</React.Fragment>)}
      {matching.length > limit && <Button secondary onPress={() => setLimit(previous => previous + 20)}>Load more</Button>}
    </>}
  </Page>;
}

function PersonalRecords({ go, back }: { go: Go; back: () => void }) {
  const date = today();
  const load = useCallback(() => gymService.completedForStatistics('0001-01-01', date), [date]);
  const r = useResource(completedKey(date), ['statistics'], load);
  const records = new Map<string, { name: string; type: string; value: number }>();
  for (const session of r.data || []) for (const exercise of session.exercises) {
    const sets = exercise.completedSets.filter(set => set.completed);
    if (!sets.length) continue;
    const value = Math.max(...sets.map(set => exercise.loadType === 'weighted' ? set.weightKg || 0 : set.reps));
    const previous = records.get(exercise.exerciseId);
    if (!previous || value > previous.value) records.set(exercise.exerciseId, {
      name: exercise.nameSnapshot, type: exercise.loadType, value,
    });
  }
  return <Page header={<Header title="Personal Records" back={back} />}>
    <State {...r} />
    {!r.loading && !r.error && !records.size && <Card><Label style={s.strong}>No records yet</Label>
      <Label style={s.muted}>Complete a workout to see exercise progress here.</Label></Card>}
    {[...records].map(([id, record]) => <Pressable key={id} onPress={() => go('exercise-progress', id)}>
      <Card><Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}>
        <Label style={s.strong}>{record.name}</Label><Label style={s.muted}>{record.type}</Label></View>
        <Badge green>{record.value} {record.type === 'weighted' ? 'kg' : 'reps'}</Badge>
      </Row></Card>
    </Pressable>)}
  </Page>;
}

function ExerciseProgress({ id, back }: { id: string; back: () => void }) {
  const date = today();
  const load = useCallback(() => gymService.completedForStatistics('0001-01-01', date), [date]);
  const r = useResource(completedKey(date), ['statistics'], load);
  const rows = (r.data || []).flatMap(session => session.exercises
    .filter(ex => ex.exerciseId === id)
    .map(ex => ({ session, ex, sets: ex.completedSets.filter(set => set.completed) }))
    .filter(row => row.sets.length > 0)).sort((a, b) => b.session.workoutDate.localeCompare(a.session.workoutDate));
  const weighted = rows[0]?.ex.loadType === 'weighted';
  const sets = rows.flatMap(row => row.sets);
  const best = sets.slice().sort((a, b) => weighted ? (b.weightKg || 0) - (a.weightKg || 0) || b.reps - a.reps : b.reps - a.reps)[0];
  const max = best ? weighted ? best.weightKg || 0 : best.reps : 0;
  const estimate = weighted ? Math.max(0, ...sets.map(set => (set.weightKg || 0) * (1 + set.reps / 30))) : 0;
  const points = rows.slice().reverse().map(row => Math.max(...row.sets.map(set => weighted ? set.weightKg || 0 : set.reps)));
  const min = points.length ? Math.min(...points) : 0;
  const high = points.length ? Math.max(...points) : 1;
  const y = (n: number) => high === min ? 55 : 90 - (n - min) / (high - min) * 70;
  const x = (i: number) => points.length < 2 ? 155 : 32 + i * 258 / (points.length - 1);
  const path = points.map((n, i) => (i ? 'L' : 'M') + x(i) + ',' + y(n)).join(' ');
  return <Page header={<Header title={rows[0]?.ex.nameSnapshot || 'Exercise progress'} back={back}
    subtitle={rows[0] ? (weighted ? 'Weighted' : 'Bodyweight') + ' · ' + rows[0].session.categorySnapshot : undefined} />}>
    <State {...r} />
    {!r.loading && !r.error && !rows.length && <Label style={s.muted}>No completed sets for this exercise yet.</Label>}
    {!!rows.length && <>
      <Row>{[
        [weighted ? 'Max weight' : 'Max reps', max.toFixed(weighted ? 1 : 0) + (weighted ? ' kg' : '')],
        ['Est. 1RM', weighted ? estimate.toFixed(1) + ' kg' : '—'],
        ['Best set', best ? (weighted ? best.weightKg + ' × ' : '') + best.reps : '—'],
      ].map(([label, value]) => <Card key={label} style={{ flex: 1, padding: 10 }}>
        <Label style={s.section}>{label}</Label><Label style={s.strong}>{value}</Label>
      </Card>)}</Row>
      <Card><Label style={s.section}>{weighted ? 'Top set weight (kg)' : 'Top set reps'}</Label>
        <View style={s.chart}><Svg width="100%" height={130} viewBox="0 0 300 110">
          {[20, 55, 90].map((n, i) => <React.Fragment key={n}><Line x1={32} x2={290} y1={n} y2={n} stroke={c.border} />
            <SvgText x={0} y={n + 3} fontSize={9} fill={c.muted}>{(high - i * (high - min) / 2).toFixed(1)}</SvgText>
          </React.Fragment>)}
          <Path d={path} stroke={c.blue} strokeWidth={2.5} fill="none" />
          {points.map((n, i) => <Circle key={i} cx={x(i)} cy={y(n)} r={3.5} stroke={c.blue} fill="#fff" strokeWidth={2} />)}
        </Svg></View>
      </Card>
      <Section>Past sessions</Section>
      {rows.map(({ session, sets: sessionSets }, i) => <Card key={session.id + ':' + i}>
        <Row style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}>
          <Label style={s.strong}>{friendlyDate(new Date(session.workoutDate + 'T12:00:00'))}</Label>
          <Label style={s.muted}>{sessionSets.length} sets</Label></View>
          <Label style={s.strong}>{sessionSets.map(set => weighted ? (set.weightKg || 0) + ' × ' + set.reps : String(set.reps)).join(' · ')}</Label>
        </Row>
      </Card>)}
    </>}
  </Page>;
}

function ProgressView({ back }: { back: () => void }) {
  const date = today();
  const load = useCallback(() => gymService.completedForStatistics(date.slice(0, 4) + '-01-01', date), [date]);
  const r = useResource('completed:year:' + date, ['statistics'], load);
  const stats = completedStatistics(r.data || []);
  return <Page header={<Header title="Workout progress" back={back} />}>
    <State {...r} />
    {!r.loading && !r.error && <>
      <StatGrid workouts={stats.sessionCount} volume={stats.volumeKg}
        week={(r.data || []).filter(x => x.workoutDate >= mondayOfWeek(date)).length}
        streak={workoutStreak(stats.dates, date)} />
      <WeeklyChart dates={(r.data || []).map(x => x.workoutDate)} through={date} />
    </>}
  </Page>;
}

export function GymWorkspace({ view, id, go, back, visitedTabs }: {
  view: string; id?: string; go: Go; back: () => void; visitedTabs?: string[];
}) {
  const tab = view === 'note-folder' ? 'notes' : (['dashboard', 'schedules', 'queue', 'history', 'notes'] as string[]).includes(view)
    ? view as GymTab : null;
  return <View style={{ flex: 1 }}>
    {visitedTabs ? visitedTabs.map(tabView => <View key={tabView}
      style={{ flex: 1, display: tabView === view ? 'flex' : 'none' }}
      accessibilityElementsHidden={tabView !== view}
      importantForAccessibility={tabView === view ? 'auto' : 'no-hide-descendants'}>
      <GymScreen view={tabView} go={go} back={back} />
    </View>) : <GymScreen view={view} id={id} go={go} back={back} />}
    {tab && <GymTabBar active={tab} go={go} />}
  </View>;
}

const GymScreen = React.memo(function GymScreen({ view, id, go, back }: { view: string; id?: string; go: Go; back: () => void }) {
  switch (view) {
    case 'new-plan': return <PlanEditor back={back} initialDay={days.find(day => day === id)} />;
    case 'view-plan':
    case 'edit-plan': return <PlanDetail id={id} editing={view === 'edit-plan'} go={go} back={back} />;
    case 'schedules': return <Schedules go={go} back={back} />;
    case 'session': return id ? <SessionView key={id} id={id} go={go} back={back} /> : <Dashboard go={go} back={back} />;
    case 'history-session': return id ? <SessionView key={id} id={id} go={go} back={back} readOnly /> : <HistoryView go={go} back={back} />;
    case 'log-exercise': return id ? <ExerciseLog id={id} go={go} back={back} /> : <Dashboard go={go} back={back} queueOnly />;
    case 'history': return <HistoryView go={go} back={back} />;
    case 'queue': return <Dashboard go={go} back={back} queueOnly />;
    case 'progress': return <ProgressView back={back} />;
    case 'records': return <PersonalRecords go={go} back={back} />;
    case 'exercise-progress': return id ? <ExerciseProgress id={id} back={back} /> : <PersonalRecords go={go} back={back} />;
    case 'settings': return <GymSettings back={back} />;
    case 'notes': return <GymNotes key="notes" go={go} back={back} />;
    case 'note-folder': return <GymNotes key={id} id={id} go={go} back={back} />;
    default: return <Dashboard go={go} back={back} />;
  }
});

function PlanDetail({ id, editing, go, back }: { id?: string; editing: boolean; go: Go; back: () => void }) {
  const r = useResource('plans:schedules', ['plans', 'schedules'], loadPlansSchedules);
  const plan = r.data?.plans.find(item => item.id === id);
  if (!plan) return <Page header={<Header title="Workout plan" back={back} />}>
    <State {...r} />
    {!r.loading && !r.error && <Label style={s.muted}>Workout plan not found.</Label>}
  </Page>;
  if (editing) return <PlanEditor key={plan.id} plan={plan} back={back} />;
  return <PlanPreview plan={plan} go={go} back={back} />;
}

function PlanPreview({ plan, go, back }: { plan: DocumentRecord<WorkoutPlan>; go: Go; back: () => void }) {
  const { frame, playing, setPlaying } = usePreviewMotion();
  const [renaming, setRenaming] = useState(false);
  return <Page header={<Header title={plan.name} back={back} onTitlePress={() => setRenaming(true)}
    right={<Button secondary icon="create-outline" onPress={() => go('edit-plan', plan.id)}>Edit</Button>} />}>
    {renaming && <Card><RenamePlanForm plan={plan} close={() => setRenaming(false)} /></Card>}
    <Row style={{ justifyContent: 'space-between' }}><Section>Exercises</Section>
      <Button secondary onPress={() => setPlaying(value => !value)}>{playing ? 'Pause' : 'Play'}</Button>
    </Row>
    {plan.exercises.map((exercise, index) => <Card key={exercise.entryId}>
      <Label style={s.strong}>{index + 1}. {exercise.nameSnapshot}</Label>
      <ExercisePreview frames={findPreview(exercise.nameSnapshot)} frame={frame} height={160} />
      <Label style={s.muted}>{exercise.targetSets} sets · {exercise.targetReps} reps
        {exercise.targetWeightKg !== null ? ' · ' + exercise.targetWeightKg + ' kg' : ' · Bodyweight'}</Label>
    </Card>)}
    <Button secondary icon="create-outline" onPress={() => go('edit-plan', plan.id)}>Edit workout</Button>
  </Page>;
}

function TargetFields({ target, onSave, onCancel }: {
  target: ExerciseTarget; onSave: (target: ExerciseTarget) => void; onCancel: () => void;
}) {
  const [sets, setSets] = useState(String(target.targetSets));
  const [reps, setReps] = useState(String(target.targetReps));
  const [weight, setWeight] = useState(String(target.targetWeightKg ?? 0));
  const [error, setError] = useState('');
  return <View style={{ gap: 8 }}>
    <Row><Input label="Sets" value={sets} change={setSets} numeric />
      <Input label="Reps" value={reps} change={setReps} numeric />
      {target.loadType === 'weighted' && <Input label="Weight (kg)" value={weight} change={setWeight} numeric />}</Row>
    <Button secondary onPress={() => {
      const values = { targetSets: numberInput(sets), targetReps: numberInput(reps),
        targetWeightKg: target.loadType === 'weighted' ? numberInput(weight) : 0 };
      const errors = validateExerciseInput(values);
      if (errors.length) { setError(errors.join(' ')); return; }
      onSave({ ...target, ...values, targetWeightKg: target.loadType === 'weighted' ? values.targetWeightKg : null });
    }}>Save exercise</Button>
    <Button secondary onPress={onCancel}>Cancel</Button>
    <ActionError error={error} />
  </View>;
}

function PlanEditor({ back, plan, initialDay }: { back: () => void; plan?: DocumentRecord<WorkoutPlan>; initialDay?: Weekday }) {
  const { service: mutations } = useGymData();
  const [category, setCategory] = useState(plan?.category || 'Chest');
  const [loadType, setLoadType] = useState<'Weighted' | 'Bodyweight'>('Weighted');
  const [targets, setTargets] = useState<ExerciseTarget[]>(plan?.exercises.map(e => ({ ...e })) || []);
  const [editingEntry, setEditingEntry] = useState<string | null>(null);
  const workoutDay = initialDay || days[(new Date().getDay() + 6) % 7];
  const [createdPlanId, setCreatedPlanId] = useState<string | null>(null);
  const excludedIds = useMemo(() => targets.map(target => target.exerciseId), [targets]);
  const [selected, setSelected] = useState<{ id: string; name: string; type: string } | null>(null);
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('12');
  const [weight, setWeight] = useState('0');
  const action = useAction();
  const [formError, setFormError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const add = () => {
    if (!selected) { setFormError('Select an exercise first.'); return; }
    if (targets.some(target => target.exerciseId === selected.id)) {
      setFormError('This exercise is already in the plan.'); return;
    }
    const weighted = selected.type === 'Weighted';
    const values = { targetSets: numberInput(sets), targetReps: numberInput(reps),
      targetWeightKg: weighted ? numberInput(weight) : 0 };
    const errors = validateExerciseInput(values);
    if (errors.length) { setFormError(errors.join(' ')); return; }
    setTargets(previous => [...previous, {
      entryId: String(Date.now()) + '-' + previous.length, exerciseId: selected.id,
      nameSnapshot: selected.name, loadType: weighted ? 'weighted' : 'bodyweight',
      targetSets: values.targetSets, targetReps: values.targetReps,
      targetWeightKg: weighted ? values.targetWeightKg : null,
    }]);
    setSelected(null); setFormError('');
  };
  return <Page header={<Header title={plan ? 'Edit workout plan' : 'Create workout plan'} back={back} />}>
    <Card>
      <SearchSelect label="Exercise category" placeholder="Choose category" value={category}
        options={[...flowCategories]} open={pickerOpen} onOpen={() => setPickerOpen(true)}
        onClose={() => setPickerOpen(false)} onSelect={value => { setCategory(value); setSelected(null); }} />
      <Label style={s.small}>Exercise type</Label>
      <Row>{(['Weighted', 'Bodyweight'] as const).map(type => <View key={type} style={{ flex: 1 }}>
        <Button secondary={loadType !== type} onPress={() => { setLoadType(type); setSelected(null); }}>{type}</Button>
      </View>)}</Row>
      <ExerciseGallery key={category + loadType} category={category} type={loadType} selected={selected?.id || ''} excludedIds={excludedIds}
        onSelect={setSelected} />
      {selected && <Label style={s.small}>Selected · {selected.name}</Label>}
        <Row><Input label="Sets" value={sets} change={setSets} numeric /><Input label="Reps" value={reps} change={setReps} numeric />
          {loadType === 'Weighted' && <Input label="Weight (kg)" value={weight} change={setWeight} numeric />}</Row>
        <Button secondary icon="add" onPress={add}>Add Exercise to Plan</Button>
      {!!formError && <ActionError error={formError} />}
    </Card>
    <Section>Plan exercises</Section>
    {!targets.length && <Label style={s.muted}>Add at least one exercise to save this plan.</Label>}
    {targets.map((t, index) => <Card key={t.entryId}>
      <Label style={s.strong}>{index + 1}. {t.nameSnapshot}</Label>
      <Label style={s.muted}>{t.targetSets} × {t.targetReps}{t.targetWeightKg !== null ? ' · ' + t.targetWeightKg + ' kg' : ''}</Label>
      {editingEntry === t.entryId && <TargetFields target={t} onCancel={() => setEditingEntry(null)}
        onSave={updated => {
          setTargets(previous => previous.map(item => item.entryId === updated.entryId ? updated : item));
          setEditingEntry(null);
        }} />}
      <Row>
        {([-1, 1] as const).map(offset => {
          const disabled = index + offset < 0 || index + offset >= targets.length;
          return <Pressable key={offset} accessibilityRole="button"
            accessibilityLabel={'Move ' + t.nameSnapshot + (offset === -1 ? ' up' : ' down')}
            accessibilityState={{ disabled }} disabled={disabled}
            onPress={() => setTargets(previous => movePlanExercise(previous, index, offset))}
            style={[s.iconButton, disabled && { opacity: 0.35 }]}>
            <Icon name={offset === -1 ? 'arrow-up' : 'arrow-down'} />
          </Pressable>;
        })}
        <Button secondary onPress={() => setEditingEntry(t.entryId)}>Edit</Button>
        <Button secondary onPress={() => {
          setTargets(p => p.filter(e => e.entryId !== t.entryId));
          if (editingEntry === t.entryId) setEditingEntry(null);
        }}>Remove</Button>
      </Row>
    </Card>)}
    <Button onPress={() => void action.run(async () => {
      if (editingEntry) throw new Error('Save or cancel the exercise edit first.');
      if (plan) await mutations.updatePlan(plan.id, {
        name: plan.name === plan.category ? category : plan.name, category, exercises: targets,
      });
      else {
        let id = createdPlanId;
        if (id) await mutations.updatePlan(id, { name: category, category, exercises: targets });
        else {
          id = await mutations.createPlan({ name: category, category, exercises: targets, isActive: true, deactivatedAt: null });
          setCreatedPlanId(id);
        }
        await mutations.createSchedule({ weekday: workoutDay, planId: id, timezone: zone, startDate: today(), endDate: null, isActive: true });
      }
    }).then(saved => { if (saved) back(); })}>{action.busy ? 'Saving…' : 'Save workout'}</Button>
    <ActionError error={action.error} />
  </Page>;
}

function RenamePlanForm({ plan, close }: { plan: DocumentRecord<WorkoutPlan>; close: () => void }) {
  const { service } = useGymData();
  const [name, setName] = useState(plan.name);
  const action = useAction();
  return <View style={{ gap: 8 }}>
    <Input label="Workout name" value={name} change={setName} />
    <Label style={s.small}>This name will change wherever this workout is scheduled.</Label>
    <Row>
      <Button onPress={() => void action.run(async () => {
        await service.renamePlan(plan.id, name);
        close();
      })}>{action.busy ? 'Saving…' : 'Save name'}</Button>
      <Button secondary onPress={close}>Cancel</Button>
    </Row>
    <ActionError error={action.error} />
  </View>;
}

function Schedules({ go }: { go: Go; back: () => void }) {
  const load = loadPlansSchedules;
  const r = useResource('plans:schedules', ['plans', 'schedules'], load);
  return <Page header={<View style={s.homeHeader}><View style={{ flex: 1 }}>
    <Label style={s.title}>Weekly Plan</Label>
  </View><Button icon="add" onPress={() => go('new-plan')}>Workout</Button></View>}>
    <State {...r} />
    {!r.loading && !r.error && <>
      {days.map((day, index) => {
        const schedules = r.data?.schedules.filter(x => x.isActive && x.weekday === day) || [];
        if (!schedules.length) return <Pressable key={day} accessibilityRole="button"
          accessibilityLabel={'Add workout for ' + dayNames[index]} onPress={() => go('new-plan', day)}>
          <Card style={{ backgroundColor: c.soft }}><Row style={{ justifyContent: 'space-between' }}>
            <Row><Badge>{day}</Badge><Label style={s.strong}>Rest Day</Label></Row>
            <Icon name="add-circle-outline" color={c.blue} />
          </Row></Card>
        </Pressable>;
        return <View key={day} style={{ gap: 8 }}>
          {schedules.map(schedule => {
            const plan = r.data?.plans.find(p => p.id === schedule.planId);
            return <Card key={schedule.id}>
              <Pressable accessibilityRole="button"
                accessibilityLabel={dayNames[index] + ' ' + (plan?.name || 'Workout plan')}
                onPress={() => go('view-plan', schedule.planId)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row><View style={{ backgroundColor: c.blue, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 }}>
                    <Label style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{day}</Label></View>
                    <Label style={s.strong}>{plan?.name || 'Workout plan'}</Label></Row>
                  <Icon name="chevron-forward" color={c.muted} size={17} />
                </Row>
                <Label style={s.muted}>{plan?.exercises.map(e => e.nameSnapshot).join(' · ')}</Label>
              </Pressable>
            </Card>;
          })}
        </View>;
      })}
    </>}
  </Page>;
}
