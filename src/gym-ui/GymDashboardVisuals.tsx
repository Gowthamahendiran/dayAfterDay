import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Card, colors as c, Icon, Label, Row, s, type IconName } from '../fitness/ui';
import { mondayOfWeek } from '../gym/domain';

export type GymTab = 'dashboard' | 'schedules' | 'queue' | 'history' | 'notes';
const tabs: { view: GymTab; label: string; icon: IconName }[] = [
  { view: 'dashboard', label: 'Home', icon: 'home-outline' },
  { view: 'schedules', label: 'Plans', icon: 'calendar-outline' },
  { view: 'queue', label: 'Start', icon: 'barbell-outline' },
  { view: 'history', label: 'History', icon: 'time-outline' },
  { view: 'notes', label: 'Notes', icon: 'document-text-outline' },
];
export function GymTabBar({ active, go }: { active: GymTab; go: (view: string) => void }) {
  return <View style={v.nav}>
    {tabs.map(tab => <Pressable key={tab.view} accessibilityRole="button"
      accessibilityState={{ selected: active === tab.view }} onPress={() => go(tab.view)}
      style={v.tab}>
      <View style={tab.view === 'queue' ? v.startIcon : undefined}>
        <Icon name={tab.view === 'dashboard' && active === 'dashboard' ? 'home' : tab.icon} size={tab.view === 'queue' ? 26 : 22}
          color={tab.view === 'queue' ? '#fff' : active === tab.view ? c.blue : c.muted} />
      </View>
      <Label style={[s.small, { color: active === tab.view ? c.blue : c.muted }]}>{tab.label}</Label>
    </Pressable>)}
  </View>;
}
export function HomeStatGrid({ total, year, volume, dates, today }: {
  total: number | null; year: number | null; volume: number | null; dates: string[] | null; today: string;
}) {
  const weeks = new Set((dates || []).map(mondayOfWeek));
  let week = mondayOfWeek(today);
  if (!weeks.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (weeks.has(week)) { streak++; week = addDays(week, -7); }
  const stats = [
    ['Workouts', String(total ?? '—'), ''], ['This year', String(year ?? '—'), ''],
    ['Volume lifted', volume === null ? '—' : volume >= 1000000 ? (volume / 1000000).toFixed(2) + ' M' : Math.round(volume).toLocaleString(), 'kg'],
    ['Current streak', dates === null ? '—' : String(streak), 'wk'],
  ];
  return <View style={v.grid}>{stats.map(([label, value, unit]) =>
    <Card key={label} style={v.stat}><Label style={s.section}>{label}</Label>
      <Row><Label style={v.number}>{value}</Label>{!!unit && <Label style={s.muted}>{unit}</Label>}</Row>
    </Card>)}</View>;
}
function addDays(date: string, count: number) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}
export function workoutStreak(dates: string[], today: string) {
  const unique = new Set(dates);
  let day = unique.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (unique.has(day)) { count++; day = addDays(day, -1); }
  return count;
}
export function StatGrid({ workouts, volume, week, streak }: {
  workouts: number | null; volume: number | null; week: number | null; streak: number | null;
}) {
  const stats = [
    ['Workouts this year', String(workouts ?? '—'), ''], ['This week', String(week ?? '—'), ''],
    ['Volume lifted', volume === null ? '—' : volume >= 1000000 ? (volume / 1000000).toFixed(2) + ' M' : Math.round(volume).toLocaleString(), 'kg'],
    ['Day streak', String(streak ?? '—'), 'days'],
  ];
  return <View style={v.grid}>{stats.map(([label, value, unit]) =>
    <Card key={label} style={v.stat}><Label style={s.section}>{label}</Label>
      <Row><Label style={v.number}>{value}</Label>{!!unit && <Label style={s.muted}>{unit}</Label>}</Row>
    </Card>)}</View>;
}
export function WeeklyChart({ dates, through }: { dates: string[] | null; through: string }) {
  const first = mondayOfWeek(through.slice(0, 4) + '-01-01');
  const last = mondayOfWeek(through);
  const weeks: string[] = [];
  for (let d = first; d <= last; d = addDays(d, 7)) weeks.push(d);
  const counts = new Map<string, number>();
  (dates || []).forEach(d => { const key = mondayOfWeek(d); counts.set(key, (counts.get(key) || 0) + 1); });
  const max = Math.max(1, ...weeks.map(w => counts.get(w) || 0));
  const average = (dates || []).filter(d => d >= first).length / Math.max(1, weeks.length);
  return <Card>
    <Row style={{ justifyContent: 'space-between' }}><Label style={s.section}>Workouts / week · {through.slice(0, 4)}</Label>
      <Badge>avg {dates === null ? '—' : average.toFixed(1)}</Badge></Row>
    <View style={v.bars}>{weeks.map(w => {
      const count = counts.get(w) || 0;
      return <View key={w} style={[v.bar, { height: count ? Math.max(5, count / max * 100) + '%' : 3,
        backgroundColor: count ? c.blue : c.pale }]} />;
    })}</View>
    <Row style={{ justifyContent: 'space-between' }}>
      {['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov', 'Dec'].map(m => <Label key={m} style={s.small}>{m}</Label>)}
    </Row>
    {dates === null ? <Label style={s.muted}>Activity is currently unavailable.</Label>
      : !dates.length && <Label style={s.muted}>Complete a workout to see your activity here.</Label>}
  </Card>;
}
const v = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'flex-end', borderTopWidth: 1, borderColor: c.border,
    backgroundColor: c.bg, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 48 },
  startIcon: { backgroundColor: c.blue, borderRadius: 30, width: 54, height: 54,
    borderWidth: 3, borderColor: '#fff', marginTop: -18, elevation: 4, shadowColor: c.blue,
    shadowOpacity: 0.25, shadowRadius: 5, shadowOffset: { width: 0, height: 2 },
    alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '48%', flexGrow: 1, flexBasis: '44%', minWidth: 125, gap: 4, padding: 14 },
  number: { color: c.ink, fontSize: 27, fontWeight: '800' },
  bars: { height: 100, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { flex: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4, minWidth: 1 },
});
