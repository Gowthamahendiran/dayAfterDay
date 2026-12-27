import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { flowGroups, type FlowExercise } from './flow';
import { Button, colors, Label, Row, s } from './ui';
import { ExercisePreview, usePreviewMotion } from './ExercisePreview';

const PAGE_SIZE = 4;

export function ExerciseGallery({ category, selected, onSelect, type, excludedIds }: {
  category: string; selected: string; onSelect: (exercise: FlowExercise) => void; type?: 'Weighted' | 'Bodyweight';
  excludedIds?: readonly string[];
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [width, setWidth] = useState(0);
  const { frame, playing, setPlaying } = usePreviewMotion();
  const entries = useMemo(() => flowGroups[category]?.() || [], [category]);
  const matches = useMemo(() => {
    const excluded = new Set(excludedIds);
    return entries.filter(e => !excluded.has(e.id) && (!type || e.type === type) &&
      e.name.toLowerCase().includes(query.trim().toLowerCase()));
  }, [entries, query, type, excludedIds]);
  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1));
  return <View style={{ gap: 10 }}>
    <Row style={{ justifyContent: 'space-between' }}>
      <Label style={s.strong}>Exercise Name</Label>
      <Button secondary onPress={() => setPlaying(p => !p)}>{playing ? 'Pause' : 'Play'}</Button>
    </Row>
    <TextInput value={query} onChangeText={text => { setQuery(text); setPage(0); }}
      placeholder="Search exercises..." placeholderTextColor="#747b88" accessibilityLabel="Search exercises"
      style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, color: colors.ink }} />
    <Label style={s.small}>Select an exercise below. Previews play automatically when motion is enabled.</Label>
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {matches.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(exercise => <Pressable key={exercise.id} accessibilityRole="button"
        accessibilityState={{ selected: selected === exercise.id }} onPress={() => onSelect(exercise)}
        style={{ width: width ? Math.floor((width - 12) / 2) : '47%', borderRadius: 14, borderWidth: 2,
          borderColor: selected === exercise.id ? colors.blue : colors.border, overflow: 'hidden', backgroundColor: colors.card }}>
        <View style={{ paddingHorizontal: 9, height: 76, justifyContent: 'center' }}>
          <Text numberOfLines={2} style={[s.strong, { fontSize: 14, lineHeight: 18 }]}>{exercise.name}</Text>
          <Text numberOfLines={1} style={s.small}>{exercise.equipment}</Text>
        </View>
        <ExercisePreview frames={exercise.frames} frame={frame} height={124} />
        {new Set(exercise.frames).size < 2 && <Text style={[s.small, { padding: 6 }]}>Still preview</Text>}
      </Pressable>)}
    </View>
    {!matches.length && <Label style={s.muted}>No available exercises match this selection. Try another search or category.</Label>}
    {matches.length > PAGE_SIZE && <Row style={{ justifyContent: 'space-between' }}>
      {currentPage > 0 ? <Button secondary onPress={() => setPage(currentPage - 1)}>Previous</Button> : <View />}
      <Label style={s.small}>Page {currentPage + 1} of {Math.ceil(matches.length / PAGE_SIZE)}</Label>
      {((currentPage + 1) * PAGE_SIZE < matches.length) && <Button secondary onPress={() => setPage(currentPage + 1)}>Next</Button>}
    </Row>}
    <Label style={s.small}>Artwork by Flow Exercise Dataset · Illustrative previews</Label>
  </View>;
}
